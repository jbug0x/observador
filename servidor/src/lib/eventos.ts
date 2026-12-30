// O log ao vivo: os eventos de todos os servidores em uma lista só, em linguagem comum.
import { and, eq, sql, type SQL } from "drizzle-orm";
import { createHash } from "node:crypto";
import type { Bd } from "@/db/conexao";
import { eventos, servidores } from "@/db/schema";
import { dataHora, dia, hora } from "./datas";
import { codigosDoMotivo, descrever, EVENTOS_DE_FALHA, EVENTOS_DE_LOGIN, loginCerto, type Descricao, type Via } from "./explicacoes";
import { COPIA_DE_OUTRO_DC, FALHA, LOGIN, POR_LDAP } from "./falhas";
import { pode } from "./papeis";
import type { Papel } from "@/db/schema";

const lista = (ids: readonly number[]) =>
  sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  );
const DE_BLOQUEIO = [4740, 4767];
const LOG_APAGADO = 1102;
const DE_LOGIN = [...new Set<number>([...EVENTOS_DE_FALHA, ...EVENTOS_DE_LOGIN])];
const ANALISAVEIS = new Set<number>([...DE_LOGIN, ...DE_BLOQUEIO]);

const CONDICAO = {
  falhas: FALHA,
  logins: LOGIN,
  bloqueios: sql`(canal = 'Security' and evento_id in (${lista(DE_BLOQUEIO)}))`,
  alteracoes: sql`(canal = 'Security' and evento_id not in (${lista([...DE_LOGIN, ...DE_BLOQUEIO, LOG_APAGADO])}))`,
  sistema: sql`(canal <> 'Security' or evento_id = ${LOG_APAGADO})`,
};
export type TipoDeEvento = keyof typeof CONDICAO;

/** Mudanças em contas e grupos fazem parte da auditoria, que nem todo papel vê. */
export const tiposDoPapel = (papel: Papel): TipoDeEvento[] =>
  pode(papel, "auditoria")
    ? ["falhas", "logins", "bloqueios", "alteracoes", "sistema"]
    : pode(papel, "bloqueios")
      ? ["falhas", "logins", "bloqueios", "sistema"]
      : [];

/** Trata %, _ e \ como texto comum na busca. */
const contendo = (texto: string) => `%${texto.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`;

export type EventoDaLista = Descricao & {
  chave: string;
  em: number;
  dia: string;
  hora: string;
  servidor: string;
  /** Conta que entrou, tentou entrar ou foi bloqueada: dá para analisar. */
  conta: string | null;
};

export type FiltroDeEventos = {
  tipos: TipoDeEvento[];
  servidorId?: number;
  /** Parte do nome da conta, do computador ou do endereço. */
  texto?: string;
  /** O nome exato da conta. */
  conta?: string;
  contaCom?: string;
  origemCom?: string;
  motivo?: string;
  via?: Via;
  eventoId?: number;
  desde?: Date;
  ate?: Date;
  antes?: number;
};

const textos = (valores: string[]) =>
  sql.join(
    valores.map((v) => sql`${v}`),
    sql`, `,
  );
function doMotivo(motivo: string) {
  const { kerberos, ntlm } = codigosDoMotivo(motivo);
  const casos = [
    kerberos.length > 0 && sql`(evento_id in (4768, 4771) and codigo in (${textos(kerberos)}))`,
    ntlm.length > 0 && sql`(evento_id in (4625, 4776) and codigo in (${textos(ntlm)}))`,
  ].filter((c) => c !== false);
  return casos.length > 0 ? sql`(canal = 'Security' and (${sql.join(casos, sql` or `)}))` : sql`false`;
}
const PROCESSO = sql`trim(coalesce(dados->>'LogonProcessName', ''))`;
const DA_VIA: Record<Via, SQL> = {
  kerberos: sql`evento_id in (4768, 4771)`,
  ntlm: sql`(evento_id = 4776 or (evento_id in (4624, 4625) and ${PROCESSO} = 'NtLmSsp'))`,
  ldap: POR_LDAP,
  radius: sql`(evento_id in (4624, 4625) and ${PROCESSO} = 'CHAP')`,
  tela: sql`(evento_id in (4624, 4625) and ${PROCESSO} = 'User32')`,
};

/**
 * Os eventos sem repetição. No NTLM, o Windows grava a mesma tentativa como 4776 e 4625 (ou 4624, se
 * deu certo) no mesmo servidor: só este, mais completo, fica. A cópia que um DC repassa ao outro
 * também sai.
 */
function semRepetir({ tipos, servidorId, texto, conta, contaCom, origemCom, motivo, via, eventoId, desde, ate, antes }: FiltroDeEventos, limite: number) {
  const partes: SQL[] = [
    sql`(${sql.join(
      tipos.map((t) => CONDICAO[t]),
      sql` or `,
    )})`,
  ];
  if (servidorId) partes.push(sql`servidor_id = ${servidorId}`);
  if (antes) partes.push(sql`ocorrido_em <= ${new Date(antes).toISOString()}::timestamptz`);
  if (ate) partes.push(sql`ocorrido_em <= ${ate.toISOString()}::timestamptz`);
  if (desde) partes.push(sql`ocorrido_em >= ${desde.toISOString()}::timestamptz`);
  if (conta) partes.push(sql`lower(alvo_nome) = lower(${conta})`);
  if (contaCom) {
    const q = contendo(contaCom);
    partes.push(sql`(lower(alvo_nome) like ${q} or lower(autor_nome) like ${q} or lower(dados->>'MemberName') like ${q})`);
  }
  if (motivo) partes.push(doMotivo(motivo));
  if (eventoId) partes.push(sql`evento_id = ${eventoId}`);
  if (texto) {
    const q = contendo(texto);
    partes.push(sql`(lower(alvo_nome) like ${q} or lower(autor_nome) like ${q} or lower(maquina) like ${q} or ip like ${q})`);
  }
  // Os dois registros de uma tentativa trazem origem e caminho diferentes. Se o filtro pode escolher
  // o 4776, o par dele precisa vir junto para ser reconhecido, e o filtro se repete no fim.
  const depois: SQL[] = [];
  if (via) {
    const pedida = sql`(canal = 'Security' and ${DA_VIA[via]})`;
    if (via === "ntlm") depois.push(pedida);
    else partes.push(pedida);
  }
  if (origemCom) {
    const q = contendo(origemCom);
    depois.push(sql`(lower(case when ${POR_LDAP} then null else maquina end) like ${q} or ip like ${q})`);
  }
  if (depois.length > 0) partes.push(sql`((${sql.join(depois, sql` and `)}) or evento_id in (4624, 4625))`);
  // Sem esses filtros, basta ler o dobro do pedido, e não o período inteiro.
  const parar = depois.length === 0 ? sql`limit ${limite * 2 + 2}` : sql``;
  return sql`(
    select * from (
      select *, case when ${POR_LDAP} then null else maquina end as computador,
        bool_or(evento_id in (4624, 4625)) over (
          partition by servidor_id, lower(alvo_nome), (evento_id = 4624 or coalesce(codigo, '') = '0x0') order by ocorrido_em
          range between interval '1 second' preceding and interval '1 second' following
        ) as tem_par
      from (
        select servidor_id, registro, ocorrido_em, evento_id, canal, codigo, alvo_nome, alvo_sid, autor_nome, maquina, ip, dados
        from (
          select * from ${eventos}
          where ${sql.join(partes, sql` and `)}
          order by ocorrido_em desc
          offset 0
        ) eventos
        where not ${COPIA_DE_OUTRO_DC}
        order by ocorrido_em desc
        ${parar}
      ) recentes
    ) u
    where ${sql.join([sql`not (evento_id = 4776 and coalesce(tem_par, false))`, ...depois], sql` and `)}
    order by ocorrido_em desc, servidor_id, registro desc
    limit ${limite}
  )`;
}

/** Do mais recente para o mais antigo. */
export async function buscarEventos(bd: Bd, filtro: FiltroDeEventos, limite: number) {
  if (filtro.tipos.length === 0) return [];
  const linhas = await bd.execute<{
    servidor_id: number;
    registro: string;
    ocorrido_em: string;
    evento_id: number;
    canal: string;
    codigo: string | null;
    alvo_nome: string | null;
    alvo_sid: string | null;
    autor_nome: string | null;
    computador: string | null;
    ip: string | null;
    dados: Record<string, string>;
    servidor: string;
  }>(sql`
    select u.*, s.nome as servidor
    from ${semRepetir(filtro, limite)} u join ${servidores} s on s.id = u.servidor_id
    order by ocorrido_em desc, servidor_id, registro desc`);
  return linhas.map((l) => {
    const em = new Date(l.ocorrido_em);
    return {
      chave: `${l.servidor_id}-${l.canal === "Security" ? "s" : "o"}-${l.registro}-${em.getTime()}`,
      em,
      registro: l.registro,
      servidor: l.servidor,
      canal: l.canal,
      eventoId: l.evento_id,
      codigo: l.codigo,
      alvo: l.alvo_nome,
      sid: l.alvo_sid,
      autor: l.autor_nome,
      computador: l.computador,
      ip: l.ip,
      dados: l.dados,
    };
  });
}

/** Conta até o máximo pedido: acima dele, o número exato não vale a espera. */
export async function contarEventos(bd: Bd, filtro: FiltroDeEventos, maximo: number) {
  if (filtro.tipos.length === 0) return 0;
  const [{ total }] = await bd.execute<{ total: number }>(sql`select count(*)::int as total from ${semRepetir(filtro, maximo)} u`);
  return total;
}

export function tipoDoEvento({ canal, eventoId, codigo }: { canal: string; eventoId: number; codigo: string | null }): TipoDeEvento {
  if (canal !== "Security" || eventoId === LOG_APAGADO) return "sistema";
  if (loginCerto(eventoId, codigo)) return "logins";
  if (DE_LOGIN.includes(eventoId)) return "falhas";
  return DE_BLOQUEIO.includes(eventoId) ? "bloqueios" : "alteracoes";
}

export async function listarEventos(bd: Bd, filtro: FiltroDeEventos, limite: number) {
  return (await buscarEventos(bd, filtro, limite)).map(
    (e): EventoDaLista => ({
      ...descrever(e),
      chave: e.chave,
      em: e.em.getTime(),
      dia: dia(e.em),
      hora: hora(e.em, true),
      servidor: e.servidor,
      conta: e.canal === "Security" && ANALISAVEIS.has(e.eventoId) ? e.alvo : null,
    }),
  );
}

/** Muda quando a lista muda, para não reenviar o que a tela já tem. */
export const marcaDaLista = (itens: EventoDaLista[]) =>
  createHash("sha1")
    .update(itens.map((e) => e.chave).join())
    .digest("base64url")
    .slice(0, 12);

/** Os campos originais de um evento, se o papel puder vê-lo. */
export async function abrirEvento(bd: Bd, chave: string, tipos: TipoDeEvento[]) {
  const partes = /^(\d{1,9})-([so])-(\d{1,15})-(\d{1,14})$/.exec(chave);
  if (!partes || tipos.length === 0) return null;
  const quando = new Date(Number(partes[4]));
  if (Number.isNaN(quando.getTime())) return null;
  const [evento] = await bd
    .select({
      eventoId: eventos.eventoId,
      canal: eventos.canal,
      provedor: eventos.provedor,
      dados: eventos.dados,
      recebidoEm: eventos.recebidoEm,
      sid: eventos.alvoSid,
      codigo: eventos.codigo,
    })
    .from(eventos)
    .where(
      and(
        eq(eventos.servidorId, Number(partes[1])),
        eq(eventos.registro, Number(partes[3])),
        eq(eventos.ocorridoEm, quando),
        partes[2] === "s" ? sql`canal = 'Security'` : sql`canal <> 'Security'`,
        sql`(${sql.join(
          tipos.map((t) => CONDICAO[t]),
          sql` or `,
        )})`,
      ),
    )
    .limit(1);
  if (!evento) return null;
  const principais: [string, string | null][] = [
    ["Aconteceu em", dataHora(quando)],
    ["Chegou ao Observador em", dataHora(evento.recebidoEm)],
    ["Evento do Windows", `${evento.eventoId}, log ${evento.canal}`],
    ["Código", evento.codigo],
    ["SID da conta", evento.sid],
  ];
  const vazio = (valor: string) => !valor || valor === "-" || valor === "S-1-0-0" || valor === "0x0";
  return {
    principais: principais.filter(([, valor]) => valor) as [string, string][],
    originais: Object.entries(evento.dados)
      .filter(([, valor]) => !vazio(valor))
      .sort(([a], [b]) => a.localeCompare(b, "pt-BR", { numeric: true })),
  };
}
export type EventoAberto = NonNullable<Awaited<ReturnType<typeof abrirEvento>>>;
