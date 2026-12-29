import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Formulario } from "@/components/formulario";
import { Campo, Entrada, Secao, Titulo } from "@/components/ui";
import { obterBd } from "@/db";
import { usuarios } from "@/db/schema";
import { exigir } from "@/lib/auth";
import { lerId } from "@/lib/ids";
import { acaoAlterar, acaoRedefinirSenha } from "../acoes";
import { EscolhaPapel } from "../escolha-papel";

export const metadata: Metadata = { title: "Usuário" };

export default async function PaginaUsuario({ params }: { params: Promise<{ id: string }> }) {
  await exigir("administrar");
  const id = lerId((await params).id);
  if (!id) notFound();
  const [usuario] = await obterBd()
    .select({ nome: usuarios.nome, login: usuarios.login, papel: usuarios.papel, ativo: usuarios.ativo })
    .from(usuarios)
    .where(eq(usuarios.id, id));
  if (!usuario) notFound();
  return (
    <>
      <p className="mb-2">
        <Link href="/administracao/usuarios" className="text-teal-900 underline">
          Voltar para usuários
        </Link>
      </p>
      <Titulo descricao={`Login: ${usuario.login}`}>{usuario.nome}</Titulo>
      <Secao titulo="Dados e acesso">
        <Formulario acao={acaoAlterar.bind(null, id)} botao="Salvar">
          <Campo rotulo="Nome">
            <Entrada name="nome" defaultValue={usuario.nome} maxLength={120} required />
          </Campo>
          <EscolhaPapel atual={usuario.papel} />
          <label className="flex items-center gap-2">
            <input type="checkbox" name="ativo" value="sim" defaultChecked={usuario.ativo} className="size-4" />
            Pode entrar no sistema
          </label>
        </Formulario>
      </Secao>
      <Secao titulo="Esqueceu a senha?">
        <p className="mb-3">Cria uma senha temporária e encerra as sessões abertas dessa pessoa.</p>
        <Formulario acao={acaoRedefinirSenha.bind(null, id)} botao="Criar senha temporária" discreto />
      </Secao>
    </>
  );
}
