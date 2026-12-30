// Falhas de login somadas: quantas, quando e de quem. E os logins que deram certo, para comparar.
import { sql } from "drizzle-orm";
import type { Bd } from "@/db/conexao";
import { eventos, servidores } from "@/db/schema";
import { FUSO } from "./datas";
import { EVENTOS_DE_FALHA, EVENTOS_DE_LOGIN } from "./explicacoes";
import { SEM_ERRO } from "./normalizar";

const lista = (ids: readonly number[]) =>
  sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  );

/** Falha de login. O 4768 e o 4776 só são falha quando o código não é zero. */
const ehFalha = (tabela: "eventos" | "original") => {
  const t = sql.raw(tabela);
  return sql`(${t}.canal = 'Security' and ${t}.evento_id in (${lista(EVENTOS_DE_FALHA)})
    and not (${t}.evento_id in (4768, 4776) and coalesce(${t}.codigo, '') = ${SEM_ERRO}))`;
};
export const FALHA = ehFalha("eventos");
/** Login que deu certo. */
export const LOGIN = sql`(eventos.canal = 'Security' and eventos.evento_id in (${lista(EVENTOS_DE_LOGIN)})
  and (eventos.evento_id = 4624 or eventos.codigo = ${SEM_ERRO}))`;

export type FiltroDeFalhas = { desde: Date; ate: Date; servidorId?: number; conta?: string };

/** Validação de senha pedida por outro sistema, pelo LDAP do controlador de domínio. */
export const POR_LDAP = sql`(evento_id in (4624, 4625) and trim(dados->>'LogonProcessName') = 'Advapi'
  and right(lower(dados->>'ProcessName'), 9) = 'lsass.exe')`;

/**
 * Um DC que recusa a senha confere com o DC principal, e os dois gravam a mesma tentativa. No
 * principal, a origem é o endereço do outro DC. Só é cópia se o original também estiver aqui.
 *
 * Para poucas linhas, como no log. Use sobre uma subconsulta chamada "eventos" e terminada em
 * "offset 0": direto na tabela, o Postgres repete esta busca para cada partição, e a consulta
 * passa de milissegundos para segundos.
 */
export const COPIA_DE_OUTRO_DC = sql`(eventos.canal = 'Security' and eventos.evento_id = 4771 and exists (
  select 1 from servidores outro join eventos original on original.servidor_id = outro.id
  where outro.endereco = eventos.ip and outro.id <> eventos.servidor_id
    and ${ehFalha("original")}
    and lower(original.alvo_nome) = lower(eventos.alvo_nome)
    and original.ocorrido_em between eventos.ocorrido_em - interval '1 second' and eventos.ocorrido_em + interval '1 second'
))`;

/**
 * As falhas do período, sem repetição: no NTLM, o Windows grava a mesma tentativa como 4776 e
 * 4625, no mesmo servidor e quase no mesmo instante. Fica o 4625, que traz mais detalhes.
 *
 * No LDAP, o "computador" do evento é o próprio controlador de domínio. A origem é o endereço.
 */
function semRepetir({ desde, ate, servidorId, conta }: FiltroDeFalhas) {
  // O servidor é filtrado só no fim: para achar as cópias, é preciso ver os eventos dos outros.
  return sql`(
    select * from (
      select servidor_id, ocorrido_em, evento_id, codigo, alvo_nome, ip, dados,
        case when ${POR_LDAP} then null else maquina end as computador,
        bool_or(evento_id = 4625) over (
          partition by servidor_id, lower(alvo_nome) order by ocorrido_em
          range between interval '1 second' preceding and interval '1 second' following
        ) as tem_par,
        array_agg(servidor_id) over (
          partition by lower(alvo_nome) order by ocorrido_em
          range between interval '1 second' preceding and interval '1 second' following
        ) as gravada_em
      from ${eventos}
      where ${FALHA}
        and ocorrido_em >= ${desde.toISOString()}::timestamptz and ocorrido_em <= ${ate.toISOString()}::timestamptz
        ${conta ? sql`and lower(alvo_nome) = lower(${conta})` : sql``}
    ) todas
    where not (evento_id = 4776 and tem_par)
      ${servidorId ? sql`and servidor_id = ${servidorId}` : sql``}
      -- A mesma regra de COPIA_DE_OUTRO_DC, em uma passada só: aqui já estão todas as falhas do período.
      and not (evento_id = 4771 and exists (
        select 1 from servidores outro
        where outro.endereco = todas.ip and outro.id <> todas.servidor_id and outro.id = any(todas.gravada_em)
      ))
  )`;
}

/** Falhas por hora ou dia do fuso configurado, com zero onde não houve nada. A soma é o total do período. */
export async function falhasPorIntervalo(bd: Bd, filtro: FiltroDeFalhas, unidade: "hour" | "day") {
  const { desde, ate } = filtro;
  const passo = unidade === "hour" ? "1 hour" : "1 day";
  const linhas = await bd.execute<{ inicio: string; total: number }>(sql`
    with contagem as (
      select date_trunc(${unidade}::text, ocorrido_em, ${FUSO}::text) as inicio, count(*)::int as total
      from ${semRepetir(filtro)} f
      group by 1
    )
    select serie.inicio, coalesce(contagem.total, 0) as total
    from generate_series(
      date_trunc(${unidade}::text, ${desde.toISOString()}::timestamptz, ${FUSO}::text),
      ${ate.toISOString()}::timestamptz, ${passo}::interval, ${FUSO}::text
    ) as serie(inicio)
    left join contagem using (inicio)
    order by 1`);
  return linhas.map((l) => ({ inicio: new Date(l.inicio), total: Number(l.total) }));
}

/** Contas com mais falhas, com o motivo e a origem mais comuns de cada uma. */
export async function contasComFalhas(bd: Bd, filtro: FiltroDeFalhas, limite: number) {
  const linhas = await bd.execute<{
    conta: string | null;
    total: number;
    ultima: string;
    motivo: string;
    origem: string | null;
    origens: number;
    onde: string;
  }>(sql`
    select max(alvo_nome) as conta, count(*)::int as total, max(ocorrido_em) as ultima,
      mode() within group (order by evento_id || ' ' || coalesce(codigo, '')) as motivo,
      mode() within group (order by coalesce(computador, ip)) as origem,
      count(distinct lower(coalesce(computador, ip)))::int as origens,
      string_agg(distinct s.nome, ', ') as onde
    from ${semRepetir(filtro)} f join ${servidores} s on s.id = f.servidor_id
    group by lower(alvo_nome)
    order by count(*) desc, max(ocorrido_em) desc
    limit ${limite}`);
  return linhas.map((l) => {
    const [eventoId, codigo] = l.motivo.split(" ");
    return { ...l, ultima: new Date(l.ultima), eventoId: Number(eventoId), codigo: codigo || null };
  });
}

/** Cada tentativa de uma conta, da mais recente para a mais antiga. */
export async function falhasDaConta(bd: Bd, filtro: FiltroDeFalhas & { conta: string }, limite: number) {
  const linhas = await bd.execute<{
    conta: string;
    em: string;
    evento_id: number;
    codigo: string | null;
    computador: string | null;
    ip: string | null;
    dados: Record<string, string>;
    servidor: string;
  }>(sql`
    select alvo_nome as conta, ocorrido_em as em, evento_id, codigo, computador, ip, dados, s.nome as servidor
    from ${semRepetir(filtro)} f join ${servidores} s on s.id = f.servidor_id
    order by ocorrido_em desc
    limit ${limite}`);
  return linhas.map(({ evento_id, em, ...l }) => ({ ...l, eventoId: evento_id, em: new Date(em) }));
}

/** Os logins da conta que deram certo, do mais recente para o mais antigo. */
export async function loginsDaConta(bd: Bd, { desde, ate, conta }: FiltroDeFalhas & { conta: string }, limite: number) {
  const linhas = await bd.execute<{
    em: string;
    evento_id: number;
    computador: string | null;
    ip: string | null;
    dados: Record<string, string>;
  }>(sql`
    select ocorrido_em as em, evento_id, case when ${POR_LDAP} then null else maquina end as computador, ip, dados
    from ${eventos}
    where ${LOGIN} and lower(alvo_nome) = lower(${conta})
      and ocorrido_em >= ${desde.toISOString()}::timestamptz and ocorrido_em <= ${ate.toISOString()}::timestamptz
    order by ocorrido_em desc
    limit ${limite}`);
  return linhas.map(({ evento_id, em, ...l }) => ({ ...l, eventoId: evento_id, em: new Date(em) }));
}

/** Agentes anteriores à versão 0.4.0 não enviam os logins que deram certo. */
export async function temLogins(bd: Bd, { desde }: { desde: Date }) {
  const linhas = await bd.execute(sql`
    select 1 from ${eventos} where ${LOGIN} and ocorrido_em >= ${desde.toISOString()}::timestamptz limit 1`);
  return linhas.length > 0;
}

/** Contas que falharam a partir do mesmo endereço. */
export async function contasDaOrigem(bd: Bd, filtro: FiltroDeFalhas, ip: string) {
  const linhas = await bd.execute<{ conta: string; total: number }>(sql`
    select max(alvo_nome) as conta, count(*)::int as total
    from ${semRepetir(filtro)} f
    where ip = ${ip} and alvo_nome is not null
    group by lower(alvo_nome)
    order by count(*) desc`);
  return linhas.map((l) => ({ conta: l.conta, total: l.total }));
}
