// Bloqueios são montados na consulta, a partir dos eventos. Assim um evento que chega atrasado de
// um servidor entra no lugar certo sem precisar refazer nada.
import { and, desc, eq, gte, inArray, lte, or, sql } from "drizzle-orm";
import type { Bd } from "@/db/conexao";
import { eventos, servidores } from "@/db/schema";
import { FUSO } from "./datas";
import { EVENTOS_DE_FALHA } from "./explicacoes";

const BLOQUEADA = 4740;
const DESBLOQUEADA = 4767;

/** O mesmo bloqueio aparece em mais de um controlador de domínio com poucos segundos de diferença. */
export const JANELA_MS = 2 * 60 * 1000;
const MAXIMO_EVENTOS = 5000;

export type EventoDeConta = {
  servidorId: number;
  servidor: string;
  registro: number;
  eventoId: number;
  ocorridoEm: Date;
  conta: string | null;
  sid: string | null;
  autor: string | null;
  maquina: string | null;
};

export type Bloqueio = {
  /** Aponta para um dos eventos do bloqueio; qualquer um deles serve. */
  chave: string;
  conta: string;
  sid: string | null;
  inicio: Date;
  maquina: string | null;
  servidores: string[];
  desbloqueio: { em: Date; por: string | null } | null;
  eventos: EventoDeConta[];
};

const identidade = (e: EventoDeConta) => e.sid ?? e.conta?.toLowerCase() ?? "";
export const chaveDoEvento = (e: { servidorId: number; registro: number; ocorridoEm: Date }) =>
  `${e.servidorId}-${e.registro}-${e.ocorridoEm.getTime()}`;

/** Junta os eventos da mesma conta em bloqueios. Espera a lista em ordem de horário. */
export function juntar(lista: EventoDeConta[]): Bloqueio[] {
  const abertos = new Map<string, Bloqueio>();
  const todos: Bloqueio[] = [];
  for (const e of lista) {
    const quem = identidade(e);
    const atual = abertos.get(quem);
    if (e.eventoId === DESBLOQUEADA) {
      if (atual && !atual.desbloqueio) atual.desbloqueio = { em: e.ocorridoEm, por: e.autor };
      continue;
    }
    if (atual && !atual.desbloqueio && e.ocorridoEm.getTime() - atual.inicio.getTime() <= JANELA_MS) {
      atual.eventos.push(e);
      atual.maquina ??= e.maquina;
      if (!atual.servidores.includes(e.servidor)) atual.servidores.push(e.servidor);
      continue;
    }
    const novo: Bloqueio = {
      chave: chaveDoEvento(e),
      conta: e.conta ?? e.sid ?? "Conta não informada",
      sid: e.sid,
      inicio: e.ocorridoEm,
      maquina: e.maquina,
      servidores: [e.servidor],
      desbloqueio: null,
      eventos: [e],
    };
    abertos.set(quem, novo);
    todos.push(novo);
  }
  return todos.reverse();
}

/** Trata %, _ e \ como texto comum na busca. */
const contendo = (texto: string) => `%${texto.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`;

export async function listarBloqueios(bd: Bd, filtro: { desde: Date; conta?: string; sid?: string }) {
  const linhas = await bd
    .select({
      servidorId: eventos.servidorId,
      servidor: servidores.nome,
      registro: eventos.registro,
      eventoId: eventos.eventoId,
      ocorridoEm: eventos.ocorridoEm,
      conta: eventos.alvoNome,
      sid: eventos.alvoSid,
      autor: eventos.autorNome,
      maquina: eventos.maquina,
    })
    .from(eventos)
    .innerJoin(servidores, eq(servidores.id, eventos.servidorId))
    .where(
      and(
        eq(eventos.canal, "Security"),
        inArray(eventos.eventoId, [BLOQUEADA, DESBLOQUEADA]),
        // Um pouco antes do período, para não partir ao meio um bloqueio que começou no limite.
        gte(eventos.ocorridoEm, new Date(filtro.desde.getTime() - JANELA_MS)),
        filtro.conta ? sql`lower(${eventos.alvoNome}) like ${contendo(filtro.conta)}` : undefined,
        filtro.sid ? eq(eventos.alvoSid, filtro.sid) : undefined,
      ),
    )
    .orderBy(desc(eventos.ocorridoEm), desc(eventos.registro))
    .limit(MAXIMO_EVENTOS);
  return {
    bloqueios: juntar(linhas.reverse()).filter((b) => b.inicio >= filtro.desde),
    cortado: linhas.length === MAXIMO_EVENTOS,
  };
}

export async function abrirBloqueio(bd: Bd, chave: string) {
  const partes = /^(\d{1,9})-(\d{1,15})-(\d{1,14})$/.exec(chave);
  if (!partes) return null;
  const [servidorId, registro, instante] = partes.slice(1).map(Number);
  const quando = new Date(instante);
  const [evento] = await bd
    .select({ sid: eventos.alvoSid, conta: eventos.alvoNome })
    .from(eventos)
    .where(
      and(
        eq(eventos.servidorId, servidorId),
        eq(eventos.canal, "Security"),
        eq(eventos.registro, registro),
        eq(eventos.ocorridoEm, quando),
        eq(eventos.eventoId, BLOQUEADA),
      ),
    );
  if (!evento) return null;
  const { bloqueios } = await listarBloqueios(bd, {
    desde: new Date(instante - JANELA_MS),
    ...(evento.sid ? { sid: evento.sid } : { conta: evento.conta ?? "" }),
  });
  return bloqueios.find((b) => b.eventos.some((e) => chaveDoEvento(e) === chave)) ?? null;
}

/** Falhas da conta na meia hora anterior ao bloqueio: costumam mostrar de onde ele veio. */
export const ANTES_MS = 30 * 60 * 1000;
export const MAXIMO_FALHAS = 200;

export async function falhasDoBloqueio(bd: Bd, bloqueio: Pick<Bloqueio, "sid" | "conta" | "inicio">) {
  const nome = sql`lower(${eventos.alvoNome}) = ${bloqueio.conta.toLowerCase()}`;
  return bd
    .select({
      chave: sql<string>`${eventos.servidorId} || '-' || ${eventos.canal} || '-' || ${eventos.registro}`,
      ocorridoEm: eventos.ocorridoEm,
      eventoId: eventos.eventoId,
      codigo: eventos.codigo,
      maquina: eventos.maquina,
      ip: eventos.ip,
      servidor: servidores.nome,
    })
    .from(eventos)
    .innerJoin(servidores, eq(servidores.id, eventos.servidorId))
    .where(
      and(
        eq(eventos.canal, "Security"),
        inArray(eventos.eventoId, [...EVENTOS_DE_FALHA]),
        gte(eventos.ocorridoEm, new Date(bloqueio.inicio.getTime() - ANTES_MS)),
        lte(eventos.ocorridoEm, new Date(bloqueio.inicio.getTime() + JANELA_MS)),
        bloqueio.sid ? or(eq(eventos.alvoSid, bloqueio.sid), nome) : nome,
      ),
    )
    .orderBy(desc(eventos.ocorridoEm))
    .limit(MAXIMO_FALHAS);
}
export type Falha = Awaited<ReturnType<typeof falhasDoBloqueio>>[number];

/** Máquinas e endereços vistos nas falhas, do mais frequente para o menos. */
export function origensProvaveis(falhas: Falha[]) {
  const total = new Map<string, number>();
  for (const f of falhas) {
    const origem = f.maquina ?? f.ip;
    if (origem) total.set(origem, (total.get(origem) ?? 0) + 1);
  }
  return [...total].map(([origem, vezes]) => ({ origem, vezes })).sort((a, b) => b.vezes - a.vezes);
}

const DE_FALHA = sql.join(
  EVENTOS_DE_FALHA.map((id) => sql`${id}`),
  sql`, `,
);

/** Falhas por hora ou dia do fuso configurado, com zero onde não houve nada. A soma é o total do período. */
export async function falhasPorIntervalo(bd: Bd, desde: Date, ate: Date, unidade: "hour" | "day") {
  const [de, fim] = [desde.toISOString(), ate.toISOString()];
  const passo = unidade === "hour" ? "1 hour" : "1 day";
  const linhas = await bd.execute<{ inicio: string; total: number }>(sql`
    with contagem as (
      select date_trunc(${unidade}::text, ocorrido_em, ${FUSO}::text) as inicio, count(*)::int as total
      from ${eventos}
      where canal = 'Security' and evento_id in (${DE_FALHA})
        and ocorrido_em >= ${de}::timestamptz and ocorrido_em <= ${fim}::timestamptz
      group by 1
    )
    select serie.inicio, coalesce(contagem.total, 0) as total
    from generate_series(
      date_trunc(${unidade}::text, ${de}::timestamptz, ${FUSO}::text), ${fim}::timestamptz, ${passo}::interval, ${FUSO}::text
    ) as serie(inicio)
    left join contagem using (inicio)
    order by 1`);
  return linhas.map((l) => ({ inicio: new Date(l.inicio), total: Number(l.total) }));
}
