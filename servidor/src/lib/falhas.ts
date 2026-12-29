// Falhas de login somadas: quantas, quando e de quem.
import { sql } from "drizzle-orm";
import type { Bd } from "@/db/conexao";
import { eventos, servidores } from "@/db/schema";
import { FUSO } from "./datas";
import { EVENTOS_DE_FALHA } from "./explicacoes";

const DE_FALHA = sql.join(
  EVENTOS_DE_FALHA.map((id) => sql`${id}`),
  sql`, `,
);

export type FiltroDeFalhas = { desde: Date; ate: Date; servidorId?: number; conta?: string };

/** Validação de senha pedida por outro sistema, pelo LDAP do controlador de domínio. */
export const POR_LDAP = sql`(evento_id = 4625 and trim(dados->>'LogonProcessName') = 'Advapi'
  and right(lower(dados->>'ProcessName'), 9) = 'lsass.exe')`;

/**
 * As falhas do período, sem repetição: no NTLM, o Windows grava a mesma tentativa como 4776 e
 * 4625, no mesmo servidor e quase no mesmo instante. Fica o 4625, que traz mais detalhes.
 *
 * No LDAP, o "computador" do evento é o próprio controlador de domínio. A origem é o endereço.
 */
function semRepetir({ desde, ate, servidorId, conta }: FiltroDeFalhas) {
  return sql`(
    select * from (
      select servidor_id, ocorrido_em, evento_id, codigo, alvo_nome, ip, dados,
        case when ${POR_LDAP} then null else maquina end as computador,
        bool_or(evento_id = 4625) over (
          partition by servidor_id, lower(alvo_nome) order by ocorrido_em
          range between interval '1 second' preceding and interval '1 second' following
        ) as tem_par
      from ${eventos}
      where canal = 'Security' and evento_id in (${DE_FALHA})
        and ocorrido_em >= ${desde.toISOString()}::timestamptz and ocorrido_em <= ${ate.toISOString()}::timestamptz
        ${servidorId ? sql`and servidor_id = ${servidorId}` : sql``}
        ${conta ? sql`and lower(alvo_nome) = lower(${conta})` : sql``}
    ) todas
    where not (evento_id = 4776 and tem_par)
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
