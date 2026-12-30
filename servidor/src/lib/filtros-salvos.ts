// Filtros que cada pessoa guarda na tela Logs. Só ela os vê.
import { and, asc, count, eq } from "drizzle-orm";
import type { Bd } from "@/db/conexao";
import { filtrosSalvos } from "@/db/schema";
import { escreverFiltro, lerFiltroDoLog } from "./busca";
import { ErroDeUso } from "./usuarios";

const MAXIMO = 30;
const MAIOR_NOME = 60;

export const listarFiltros = (bd: Bd, usuarioId: number) =>
  bd
    .select({ id: filtrosSalvos.id, nome: filtrosSalvos.nome, consulta: filtrosSalvos.consulta })
    .from(filtrosSalvos)
    .where(eq(filtrosSalvos.usuarioId, usuarioId))
    .orderBy(asc(filtrosSalvos.nome));

/** Salvar com um nome que já existe troca o filtro dele. */
export async function salvarFiltro(bd: Bd, usuarioId: number, nome: string, consulta: string) {
  const limpo = nome.trim().replace(/\s+/g, " ");
  if (!limpo) throw new ErroDeUso("Dê um nome ao filtro.");
  if (limpo.length > MAIOR_NOME) throw new ErroDeUso(`Use até ${MAIOR_NOME} caracteres no nome.`);
  // Passa pela leitura para guardar só o que a tela entende.
  const canonica = escreverFiltro(lerFiltroDoLog(new URLSearchParams(consulta)));
  await bd.transaction(async (tx) => {
    const [{ total }] = await tx.select({ total: count() }).from(filtrosSalvos).where(eq(filtrosSalvos.usuarioId, usuarioId));
    const [atual] = await tx
      .select({ id: filtrosSalvos.id })
      .from(filtrosSalvos)
      .where(and(eq(filtrosSalvos.usuarioId, usuarioId), eq(filtrosSalvos.nome, limpo)));
    if (!atual && total >= MAXIMO) throw new ErroDeUso(`Você já tem ${MAXIMO} filtros. Apague algum antes.`);
    await tx
      .insert(filtrosSalvos)
      .values({ usuarioId, nome: limpo, consulta: canonica })
      .onConflictDoUpdate({ target: [filtrosSalvos.usuarioId, filtrosSalvos.nome], set: { consulta: canonica } });
  });
}

export async function apagarFiltro(bd: Bd, usuarioId: number, id: number) {
  await bd.delete(filtrosSalvos).where(and(eq(filtrosSalvos.id, id), eq(filtrosSalvos.usuarioId, usuarioId)));
}
