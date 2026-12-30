// Bloqueios são montados na consulta, a partir dos eventos. Assim um evento que chega atrasado de
// um servidor entra no lugar certo sem precisar refazer nada.
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import type { BdOuTransacao } from "@/db/conexao";
import { eventos, servidores } from "@/db/schema";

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
  conta: string;
  sid: string | null;
  inicio: Date;
  maquina: string | null;
  servidores: string[];
  desbloqueio: { em: Date; por: string | null } | null;
  eventos: EventoDeConta[];
};

export const identidade = (e: { sid: string | null; conta: string | null }) => e.sid ?? e.conta?.toLowerCase() ?? "";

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

export async function listarBloqueios(bd: BdOuTransacao, filtro: { desde: Date; servidorId?: number }) {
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
        filtro.servidorId ? eq(eventos.servidorId, filtro.servidorId) : undefined,
      ),
    )
    .orderBy(desc(eventos.ocorridoEm), desc(eventos.registro))
    .limit(MAXIMO_EVENTOS);
  return {
    bloqueios: juntar(linhas.reverse()).filter((b) => b.inicio >= filtro.desde),
    cortado: linhas.length === MAXIMO_EVENTOS,
  };
}
