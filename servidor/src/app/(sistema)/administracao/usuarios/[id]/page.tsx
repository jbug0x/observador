import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { Formulario } from "@/components/formulario";
import { Janela } from "@/components/janela";
import { Campo, Elo, Entrada, Secao } from "@/components/ui";
import { obterBd } from "@/db";
import { usuarios } from "@/db/schema";
import { exigir } from "@/lib/auth";
import { lerId } from "@/lib/ids";
import { naoRemovido } from "@/lib/usuarios";
import { acaoAlterar, acaoRedefinirSenha, acaoRemover } from "../acoes";
import { EscolhaPapel } from "../escolha-papel";

export const metadata: Metadata = { title: "Usuário" };

export default async function PaginaUsuario({ params }: { params: Promise<{ id: string }> }) {
  const atual = await exigir("administrar");
  const id = lerId((await params).id);
  if (!id) notFound();
  const [usuario] = await obterBd()
    .select({ nome: usuarios.nome, login: usuarios.login, papel: usuarios.papel, ativo: usuarios.ativo, sid: usuarios.sid })
    .from(usuarios)
    .where(and(eq(usuarios.id, id), naoRemovido));
  if (!usuario) notFound();
  return (
    <>
      <p className="mb-5">
        <Elo href="/administracao/usuarios">Voltar para usuários</Elo>
      </p>
      <header className="mb-7 flex items-center gap-4">
        <Avatar nome={usuario.nome} apagado={!usuario.ativo} grande />
        <div className="min-w-0">
          <h1 className="text-3xl leading-tight font-normal tracking-tight break-words">{usuario.nome}</h1>
          <p className="font-mono text-[13px] text-suave">{usuario.login}</p>
        </div>
      </header>
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Secao titulo="Dados e acesso">
          <Formulario acao={acaoAlterar.bind(null, id)} botao="Salvar">
            <Campo rotulo="Nome">
              <Entrada name="nome" defaultValue={usuario.nome} maxLength={120} required />
            </Campo>
            <EscolhaPapel atual={usuario.papel} />
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" name="ativo" value="sim" defaultChecked={usuario.ativo} className="size-5 accent-ok" />
              Pode entrar no sistema
            </label>
          </Formulario>
        </Secao>
        <div className="grid gap-3">
          {usuario.sid ? (
            <Secao titulo="Conta do AD">
              <p className="text-suave">Entra com a senha do Windows, que não pode ser trocada por aqui.</p>
            </Secao>
          ) : (
            <Secao titulo="Esqueceu a senha?">
              <p className="mb-4 text-suave">Cria uma senha temporária e encerra as sessões abertas dessa pessoa.</p>
              <Formulario acao={acaoRedefinirSenha.bind(null, id)} botao="Criar senha temporária" discreto />
            </Secao>
          )}
          {atual.id !== id && (
            <Secao titulo="Remover usuário">
              <p className="mb-4 text-suave">Para tirar o acesso só por um tempo, desmarque “Pode entrar no sistema”.</p>
              <Janela botao="Remover usuário" titulo={`Remover ${usuario.nome}?`} discreto>
                <p className="mb-5">
                  A pessoa sai do sistema na hora e os filtros que ela salvou são apagados. O que ela já fez continua nos registros
                  de acesso. Não dá para desfazer.
                </p>
                <Formulario acao={acaoRemover.bind(null, id)} botao="Remover" />
              </Janela>
            </Secao>
          )}
        </div>
      </div>
    </>
  );
}
