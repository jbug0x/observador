"use server";

import { revalidatePath } from "next/cache";
import { obterBd } from "@/db";
import { tentar, type EstadoForm } from "@/lib/acoes";
import { exigir, ipDoPedido } from "@/lib/auth";
import { alterarAvisos, pedirTeste } from "@/lib/avisos";
import { alterarContaEmail, removerContaEmail } from "@/lib/email";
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

export async function acaoAvisos(_: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const autor = await autorAdministrador();
  return tentar(async () => {
    const ligado = (nome: string) => dados.get(nome) === "sim";
    const mudou = await alterarAvisos(obterBd(), autor, {
      avisosPara: dados.get("avisosPara"),
      avisarBloqueios: ligado("avisarBloqueios"),
      avisarServidores: ligado("avisarServidores"),
      avisarGraves: ligado("avisarGraves"),
    });
    revalidatePath("/administracao/configuracoes");
    return { sucesso: mudou ? "Avisos salvos." : "Nada mudou." };
  });
}

export async function acaoContaEmail(_: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const autor = await autorAdministrador();
  return tentar(async () => {
    const mudou = await alterarContaEmail(obterBd(), autor, Object.fromEntries(dados));
    revalidatePath("/administracao/configuracoes");
    return { sucesso: mudou ? "Conta de e-mail salva." : "Nada mudou." };
  });
}

export async function acaoRemoverContaEmail(): Promise<EstadoForm> {
  const autor = await autorAdministrador();
  return tentar(async () => {
    await removerContaEmail(obterBd(), autor);
    revalidatePath("/administracao/configuracoes");
    return {};
  });
}

export async function acaoTestarAviso(): Promise<EstadoForm> {
  const { nome } = await exigir("administrar");
  return tentar(async () => {
    await pedirTeste(obterBd(), nome);
    revalidatePath("/administracao/configuracoes");
    return { sucesso: "E-mail de teste na fila. Recarregue a página em um minuto para ver o resultado." };
  });
}
