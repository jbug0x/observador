"use server";

import { redirect } from "next/navigation";
import { obterBd } from "@/db";
import { tentar, type EstadoForm } from "@/lib/acoes";
import { encerrarSessaoAtual, guardarSessao, ipDoPedido } from "@/lib/auth";
import { entrar } from "@/lib/usuarios";

export async function acaoEntrar(_: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const resultado = await tentar(async () => {
    const credenciais = { login: String(dados.get("login") ?? ""), senha: String(dados.get("senha") ?? "") };
    await guardarSessao(await entrar(obterBd(), credenciais, await ipDoPedido()));
    return {};
  });
  if (resultado.erro) return resultado;
  redirect("/");
}

export async function acaoSair() {
  await encerrarSessaoAtual();
  redirect("/login");
}
