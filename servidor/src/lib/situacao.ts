import { eq } from "drizzle-orm";
import type { Bd } from "@/db/conexao";
import { servidores } from "@/db/schema";

export const SEM_SINAL_MS = 5 * 60 * 1000;

/** Quantos servidores estão enviando. Só totais: qualquer papel pode ver. */
export async function resumirServidores(bd: Bd, agora = Date.now()) {
  const linhas = await bd
    .select({ ultimoSinalEm: servidores.ultimoSinalEm })
    .from(servidores)
    .where(eq(servidores.ativo, true));
  const enviando = linhas.filter((s) => s.ultimoSinalEm && agora - s.ultimoSinalEm.getTime() < SEM_SINAL_MS).length;
  return { total: linhas.length, enviando, semSinal: linhas.length - enviando };
}
