// O log ao vivo: os eventos de todos os servidores em uma lista só, em linguagem comum.
import { and, eq, sql, type SQL } from "drizzle-orm";
import { createHash } from "node:crypto";
import type { Bd } from "@/db/conexao";
import { eventos, servidores } from "@/db/schema";
import { dataHora, dia, hora } from "./datas";
import { descrever, EVENTOS_DE_FALHA, type Descricao } from "./explicacoes";
import { COPIA_DE_OUTRO_DC, POR_LDAP } from "./falhas";
import { pode } from "./papeis";
import type { Papel } from "@/db/schema";

const lista = (ids: readonly number[]) =>
  sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  );
const DE_BLOQUEIO = [4740, 4767];
const LOG_APAGADO = 1102;
const ANALISAVEIS = new Set<number>([...EVENTOS_DE_FALHA, ...DE_BLOQUEIO]);

const CONDICAO = {
  falhas: sql`(canal = 'Security' and evento_id in (${lista(EVENTOS_DE_FALHA)}))`,
  bloqueios: sql`(canal = 'Security' and evento_id in (${lista(DE_BLOQUEIO)}))`,
  alteracoes: sql`(canal = 'Security' and evento_id not in (${lista([...EVENTOS_DE_FALHA, ...DE_BLOQUEIO, LOG_APAGADO])}))`,
  sistema: sql`(canal <> 'Security' or evento_id = ${LOG_APAGADO})`,
};
export type TipoDeEvento = keyof typeof CONDICAO;

/** Mudanças em contas e grupos fazem parte da auditoria, que nem todo papel vê. */
export const tiposDoPapel = (papel: Papel): TipoDeEvento[] =>
  pode(papel, "auditoria")
    ? ["falhas", "bloqueios", "alteracoes", "sistema"]
    : pode(papel, "bloqueios")
      ? ["falhas", "bloqueios", "sistema"]
      : [];

/** Trata %, _ e \ como texto comum na busca. */
const contendo = (texto: string) => `%${texto.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`;

export type EventoDaLista = Descricao & {
  chave: string;
  em: number;
  dia: string;
  hora: string;
  servidor: string;
  /** Conta que tentou entrar ou foi bloqueada: dá para analisar. */
  conta: string | null;
};

export type FiltroDeEventos = { tipos: TipoDeEvento[]; servidorId?: number; texto?: string; conta?: string; desde?: Date; antes?: number };

/**
 * Do mais recente para o mais antigo. Lê o dobro do pedido porque, no NTLM, o Windows grava a mesma
 * falha como 4776 e 4625 no mesmo servidor: só o 4625, mais completo, aparece. A cópia que um DC
 * repassa ao outro também fica de fora.
 */
export async function listarEventos(bd: Bd, { tipos, servidorId, texto, conta, desde, antes }: FiltroDeEventos, limite: number) {
  if (tipos.length === 0) return [];
  const partes: SQL[] = [
    sql`(${sql.join(
      tipos.map((t) => CONDICAO[t]),
      sql` or `,
    )})`,
  ];
  if (servidorId) partes.push(sql`servidor_id = ${servidorId}`);
  if (antes) partes.push(sql`ocorrido_em <= ${new Date(antes).toISOString()}::timestamptz`);
  if (desde) partes.push(sql`ocorrido_em >= ${desde.toISOString()}::timestamptz`);
  if (conta) partes.push(sql`lower(alvo_nome) = lower(${conta})`);
  if (texto) {
    const q = contendo(texto);
    partes.push(sql`(lower(alvo_nome) like ${q} or lower(autor_nome) like ${q} or lower(maquina) like ${q} or ip like ${q})`);
  }
  const linhas = await bd.execute<{
    servidor_id: number;
    registro: string;
    ocorrido_em: string;
    evento_id: number;
    canal: string;
    codigo: string | null;
    alvo_nome: string | null;
    autor_nome: string | null;
    computador: string | null;
    ip: string | null;
    dados: Record<string, string>;
    servidor: string;
  }>(sql`
    select u.*, s.nome as servidor from (
      select *, case when ${POR_LDAP} then null else maquina end as computador,
        bool_or(evento_id = 4625) over (
          partition by servidor_id, lower(alvo_nome) order by ocorrido_em
          range between interval '1 second' preceding and interval '1 second' following
        ) as tem_par
      from (
        select servidor_id, registro, ocorrido_em, evento_id, canal, codigo, alvo_nome, autor_nome, maquina, ip, dados
        from (
          select * from ${eventos}
          where ${sql.join(partes, sql` and `)}
          order by ocorrido_em desc
          offset 0
        ) eventos
        where not ${COPIA_DE_OUTRO_DC}
        order by ocorrido_em desc
        limit ${limite * 2 + 2}
      ) recentes
    ) u join ${servidores} s on s.id = u.servidor_id
    where not (evento_id = 4776 and coalesce(tem_par, false))
    order by ocorrido_em desc, servidor_id, registro desc
    limit ${limite}`);
  return linhas.map((l): EventoDaLista => {
    const quando = new Date(l.ocorrido_em);
    return {
      ...descrever({
        canal: l.canal,
        eventoId: l.evento_id,
        codigo: l.codigo,
        alvo: l.alvo_nome,
        autor: l.autor_nome,
        computador: l.computador,
        ip: l.ip,
        dados: l.dados,
      }),
      chave: `${l.servidor_id}-${l.canal === "Security" ? "s" : "o"}-${l.registro}-${quando.getTime()}`,
      em: quando.getTime(),
      dia: dia(quando),
      hora: hora(quando, true),
      servidor: l.servidor,
      conta: l.canal === "Security" && ANALISAVEIS.has(l.evento_id) ? l.alvo_nome : null,
    };
  });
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
