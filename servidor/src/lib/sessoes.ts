import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { BdOuTransacao } from "@/db/conexao";
import { sessoes, usuarios } from "@/db/schema";

const HORA_MS = 60 * 60 * 1000;
/** O máximo para quem é do AD: uma conta desativada lá só é percebida na entrada seguinte. */
export const SESSAO_AD_HORAS = 8;

const hash = (valor: string) => createHash("sha256").update(valor).digest("hex");

export async function abrirSessao(bd: BdOuTransacao, usuarioId: number, horas: number) {
  const valor = randomBytes(32).toString("base64url");
  const expiraEm = new Date(Date.now() + horas * HORA_MS);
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
      sid: usuarios.sid,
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
