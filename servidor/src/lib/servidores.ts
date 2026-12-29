import { createHash, randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Bd } from "@/db/conexao";
import { servidores } from "@/db/schema";

// O token tem 256 bits aleatórios, então um hash rápido basta (não é uma senha).
const hashDoToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Cadastra um servidor. O token só existe nesta resposta: o banco guarda apenas o hash. */
export async function criarServidor(bd: Bd, nome: string) {
  const limpo = nome.trim();
  if (!limpo || limpo.length > 100) throw new Error("O nome deve ter de 1 a 100 caracteres.");
  const token = `obs_${randomBytes(32).toString("base64url")}`;
  const [servidor] = await bd
    .insert(servidores)
    .values({ nome: limpo, tokenHash: hashDoToken(token) })
    .returning({ id: servidores.id, nome: servidores.nome });
  return { ...servidor, token };
}

/** Descobre o servidor pelo cabeçalho "Authorization: Bearer <token>". */
export async function autenticarAgente(bd: Bd, autorizacao: string | null) {
  const token = /^Bearer (obs_[\w-]{43})$/.exec(autorizacao ?? "")?.[1];
  if (!token) return null;
  const [servidor] = await bd
    .select({ id: servidores.id, nome: servidores.nome })
    .from(servidores)
    .where(and(eq(servidores.tokenHash, hashDoToken(token)), eq(servidores.ativo, true)));
  return servidor ?? null;
}
