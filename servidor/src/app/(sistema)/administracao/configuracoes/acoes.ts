"use server";

import { revalidatePath } from "next/cache";
import { obterBd } from "@/db";
import { tentar, type EstadoForm } from "@/lib/acoes";
import { exigir, ipDoPedido } from "@/lib/auth";
import { alterarConfiguracoes } from "@/lib/configuracoes";
import { alterarServidor, criarServidor, trocarToken } from "@/lib/servidores";

async function autorAdministrador() {
  const usuario = await exigir("administrar");
  return { usuarioId: usuario.id, ip: await ipDoPedido() };
}

export async function acaoConfigurar(_: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const autor = await autorAdministrador();
  return tentar(async () => {
    const mudou = await alterarConfiguracoes(obterBd(), autor, Object.fromEntries(dados), dados.get("confirmar") === "sim");
    revalidatePath("/", "layout");
    return { sucesso: mudou ? "Configurações salvas." : "Nada mudou." };
  });
}

export async function acaoCriarServidor(_: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const autor = await autorAdministrador();
  return tentar(async () => {
    const { nome, token } = await criarServidor(obterBd(), String(dados.get("nome") ?? ""), autor);
    revalidatePath("/", "layout");
    return { sucesso: `Servidor ${nome} cadastrado.`, token };
  });
}

export async function acaoAlterarServidor(id: number, _: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const autor = await autorAdministrador();
  return tentar(async () => {
    await alterarServidor(obterBd(), autor, id, { nome: String(dados.get("nome") ?? ""), ativo: dados.get("ativo") === "sim" });
    revalidatePath("/", "layout");
    return { sucesso: "Alterações salvas." };
  });
}

export async function acaoTrocarToken(id: number): Promise<EstadoForm> {
  const autor = await autorAdministrador();
  return tentar(async () => {
    const { nome, token } = await trocarToken(obterBd(), autor, id);
    return { sucesso: `Token de ${nome} trocado. O anterior já não vale.`, token };
  });
}
