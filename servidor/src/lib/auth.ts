import "server-only";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { obterBd } from "@/db";
import { COOKIE_SESSAO, EM_PRODUCAO } from "./cookie";
import { pode, type Permissao } from "./papeis";
import { registrar } from "./registros";
import { fecharSessao, usuarioDaSessao } from "./sessoes";

export async function guardarSessao({ valor, expiraEm }: { valor: string; expiraEm: Date }) {
  (await cookies()).set(COOKIE_SESSAO, valor, {
    httpOnly: true,
    secure: EM_PRODUCAO,
    sameSite: "lax",
    path: "/",
    expires: expiraEm,
  });
}

export async function encerrarSessaoAtual() {
  const guardados = await cookies();
  const valor = guardados.get(COOKIE_SESSAO)?.value;
  if (valor) {
    const usuario = await usuarioDaSessao(obterBd(), valor);
    await fecharSessao(obterBd(), valor);
    if (usuario) await registrar(obterBd(), { usuarioId: usuario.id, ip: await ipDoPedido() }, "saiu");
  }
  guardados.set(COOKIE_SESSAO, "", { path: "/", secure: EM_PRODUCAO, httpOnly: true, maxAge: 0 });
}

/** Usuário da sessão, ou null. Memorizado por pedido. */
export const usuarioAtual = cache(async () => {
  const valor = (await cookies()).get(COOKIE_SESSAO)?.value;
  return valor ? usuarioDaSessao(obterBd(), valor) : null;
});

/** Aceita quem ainda está com a senha temporária: só para a tela de trocá-la. */
export async function exigirUsuario() {
  return (await usuarioAtual()) ?? redirect("/login");
}

/** Chame no início de toda página e ação. Esconder o link no menu não protege nada. */
export async function exigir(permissao: Permissao) {
  const usuario = await exigirUsuario();
  if (usuario.trocarSenha) redirect("/conta");
  if (!pode(usuario.papel, permissao)) notFound();
  return usuario;
}

/** O último endereço é o que o Caddy acrescentou; os anteriores podem ter sido inventados. */
export async function ipDoPedido() {
  const cabecalho = (await headers()).get("x-forwarded-for");
  return cabecalho?.split(",").at(-1)?.trim().slice(0, 64) || null;
}
