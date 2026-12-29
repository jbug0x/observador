"use server";

import { redirect } from "next/navigation";
import { obterBd } from "@/db";
import { tentar, type EstadoForm } from "@/lib/acoes";
import { exigirUsuario, guardarSessao, ipDoPedido } from "@/lib/auth";
import { trocarSenha } from "@/lib/usuarios";

export async function acaoTrocarSenha(_: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const usuario = await exigirUsuario();
  const resultado = await tentar(async () => {
    const nova = String(dados.get("nova") ?? "");
    if (nova !== String(dados.get("repetida") ?? "")) return { erro: "As duas senhas novas estão diferentes." };
    const autor = { usuarioId: usuario.id, ip: await ipDoPedido() };
    await guardarSessao(await trocarSenha(obterBd(), autor, String(dados.get("atual") ?? ""), nova));
    return { sucesso: "Senha trocada. As outras sessões foram encerradas." };
  });
  if (resultado.sucesso && usuario.trocarSenha) redirect("/");
  return resultado;
}
