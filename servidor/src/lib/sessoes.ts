import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { BdOuTransacao } from "@/db/conexao";
import { sessoes, usuarios } from "@/db/schema";

export const DURACAO_SESSAO_MS = 12 * 60 * 60 * 1000;

const hash = (valor: string) => createHash("sha256").update(valor).digest("hex");

export async function abrirSessao(bd: BdOuTransacao, usuarioId: number) {
  const valor = randomBytes(32).toString("base64url");
  const expiraEm = new Date(Date.now() + DURACAO_SESSAO_MS);
  await bd.insert(sessoes).values({ id: hash(valor), usuarioId, expiraEm });
  return { valor, expiraEm };
}

export async function usuarioDaSessao(bd: BdOuTransacao, valor: string) {
  const [linha] = await bd
    .select({
      id: usuarios.id,
      nome: usuarios.nome,
      login: usuarios.login,
      papel: usuarios.papel,
      trocarSenha: usuarios.trocarSenha,
    })
    .from(sessoes)
    .innerJoin(usuarios, eq(usuarios.id, sessoes.usuarioId))
    .where(and(eq(sessoes.id, hash(valor)), gt(sessoes.expiraEm, new Date()), eq(usuarios.ativo, true)));
  return linha ?? null;
}
export type UsuarioAtual = NonNullable<Awaited<ReturnType<typeof usuarioDaSessao>>>;

export const fecharSessao = (bd: BdOuTransacao, valor: string) => bd.delete(sessoes).where(eq(sessoes.id, hash(valor)));

export const fecharSessoesDoUsuario = (bd: BdOuTransacao, usuarioId: number) =>
  bd.delete(sessoes).where(eq(sessoes.usuarioId, usuarioId));
