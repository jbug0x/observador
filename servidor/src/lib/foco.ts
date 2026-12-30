// O que mais importa em um servidor com uma função só, conforme o perfil do agente.
import { and, count, desc, eq, gte, inArray, max } from "drizzle-orm";
import type { Bd } from "@/db/conexao";
import { eventos } from "@/db/schema";
import { diaHora } from "./datas";
import { ERROS_DE_DISCO, FALHAS_DE_IMPRESSORA } from "./explicacoes";
import { CANAL_DE_IMPRESSAO } from "./normalizar";

const PERFIS: Record<string, string> = {
  basico: "Básico",
  impressao: "Servidor de impressão",
  arquivos: "Servidor de arquivos",
  "controlador-de-dominio": "Controlador de domínio",
};
/** O agente pode ter um perfil mais novo que o painel. */
export const nomeDoPerfil = (perfil: string) => PERFIS[perfil] ?? perfil;

const IMPRESSORAS = 8;

export async function impressorasComFalha(bd: Bd, servidorId: number, desde: Date) {
  const linhas = await bd
    .select({ impressora: eventos.alvoNome, total: count(), ultima: max(eventos.ocorridoEm) })
    .from(eventos)
    .where(
      and(
        eq(eventos.servidorId, servidorId),
        gte(eventos.ocorridoEm, desde),
        eq(eventos.canal, CANAL_DE_IMPRESSAO),
        inArray(eventos.eventoId, [...FALHAS_DE_IMPRESSORA]),
      ),
    )
    .groupBy(eventos.alvoNome)
    .orderBy(desc(count()), eventos.alvoNome);
  return {
    total: linhas.reduce((soma, l) => soma + l.total, 0),
    impressoras: linhas.slice(0, IMPRESSORAS).map((l) => ({
      nome: l.impressora ?? "Impressora não informada",
      total: l.total,
      ultima: l.ultima && diaHora(l.ultima),
    })),
    outras: Math.max(0, linhas.length - IMPRESSORAS),
  };
}

export async function errosDeDisco(bd: Bd, servidorId: number, desde: Date) {
  const [{ total, ultimo }] = await bd
    .select({ total: count(), ultimo: max(eventos.ocorridoEm) })
    .from(eventos)
    .where(
      and(
        eq(eventos.servidorId, servidorId),
        gte(eventos.ocorridoEm, desde),
        eq(eventos.canal, "System"),
        inArray(eventos.eventoId, [...ERROS_DE_DISCO]),
      ),
    );
  return { total, ultimo: ultimo && diaHora(ultimo) };
}
