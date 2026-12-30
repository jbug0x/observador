"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { obterBd } from "@/db";
import { tentar, type EstadoForm } from "@/lib/acoes";
import { exigir, ipDoPedido } from "@/lib/auth";
import {
  alterarUsuario,
  criarUsuario,
  importarUsuario,
  procurarNoAd,
  redefinirSenha,
  removerUsuario,
  type PessoaEncontrada,
} from "@/lib/usuarios";

async function autorAdministrador() {
  const usuario = await exigir("administrar");
  return { usuarioId: usuario.id, ip: await ipDoPedido() };
}

export async function acaoCriar(_: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const autor = await autorAdministrador();
  return tentar(async () => {
    const { login, senha } = await criarUsuario(obterBd(), autor, Object.fromEntries(dados));
    revalidatePath("/administracao/usuarios");
    return { sucesso: `Usuário ${login} criado.`, segredo: senha };
  });
}

export type EstadoBusca = EstadoForm & { pessoas?: PessoaEncontrada[] };

export async function acaoProcurarNoAd(_: EstadoBusca, dados: FormData): Promise<EstadoBusca> {
  const autor = await autorAdministrador();
  let pessoas: PessoaEncontrada[] = [];
  const resultado = await tentar(async () => {
    pessoas = await procurarNoAd(obterBd(), autor, Object.fromEntries(dados));
    return {};
  });
  return resultado.erro ? resultado : { pessoas };
}

export async function acaoImportar(pessoas: PessoaEncontrada[], _: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const autor = await autorAdministrador();
  return tentar(async () => {
    const pessoa = pessoas.find((p) => p.sid === dados.get("sid"));
    const { login } = await importarUsuario(obterBd(), autor, { ...pessoa, papel: dados.get("papel") });
    revalidatePath("/administracao/usuarios");
    return { sucesso: `${login} já pode entrar com a senha do Windows.` };
  });
}

export async function acaoAlterar(id: number, _: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const autor = await autorAdministrador();
  return tentar(async () => {
    await alterarUsuario(obterBd(), autor, id, {
      nome: dados.get("nome"),
      papel: dados.get("papel"),
      ativo: dados.get("ativo") === "sim",
    });
    revalidatePath("/administracao/usuarios", "layout");
    return { sucesso: "Alterações salvas." };
  });
}

export async function acaoRemover(id: number): Promise<EstadoForm> {
  const autor = await autorAdministrador();
  const resultado = await tentar(async () => {
    await removerUsuario(obterBd(), autor, id);
    return {};
  });
  if (resultado.erro) return resultado;
  revalidatePath("/administracao/usuarios");
  redirect("/administracao/usuarios");
}

export async function acaoRedefinirSenha(id: number): Promise<EstadoForm> {
  const autor = await autorAdministrador();
  return tentar(async () => {
    const { login, senha } = await redefinirSenha(obterBd(), autor, id);
    return { sucesso: `Senha de ${login} redefinida. As sessões abertas foram encerradas.`, segredo: senha };
  });
}
