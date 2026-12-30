import type { Metadata } from "next";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { Formulario } from "@/components/formulario";
import { Janela } from "@/components/janela";
import { Campo, Entrada, Ponto, Titulo, type Tom } from "@/components/ui";
import { obterBd } from "@/db";
import { adConfigurado } from "@/lib/ad";
import { exigir } from "@/lib/auth";
import { dia, hora } from "@/lib/datas";
import { DESCRICAO_PAPEIS } from "@/lib/papeis";
import { listarUsuarios } from "@/lib/usuarios";
import { acaoCriar } from "./acoes";
import { EscolhaPapel } from "./escolha-papel";
import { ImportarDoAd } from "./importar-do-ad";

export const metadata: Metadata = { title: "Usuários" };

type Usuario = Awaited<ReturnType<typeof listarUsuarios>>[number];

function situacao(u: Usuario): { tom: Tom; texto: string } {
  if (!u.ativo) return { tom: "neutro", texto: "Desativado" };
  if (u.trocarSenha) return { tom: "alerta", texto: "Falta criar a própria senha" };
  return { tom: "ok", texto: "Ativo" };
}

export default async function PaginaUsuarios() {
  await exigir("administrar");
  const usuarios = await listarUsuarios(obterBd());
  const ativos = usuarios.filter((u) => u.ativo).length;
  return (
    <>
      <Titulo
        descricao={`${ativos} ${ativos === 1 ? "pessoa pode" : "pessoas podem"} entrar no Observador.`}
        acao={
          <div className="flex flex-wrap gap-3">
            {adConfigurado() && (
              <Janela botao="Importar do AD" titulo="Importar do AD">
                <ImportarDoAd>
                  <EscolhaPapel />
                </ImportarDoAd>
              </Janela>
            )}
            <Janela botao="Novo usuário" titulo="Novo usuário">
              <Formulario acao={acaoCriar} botao="Criar usuário">
                <Campo rotulo="Nome">
                  <Entrada name="nome" maxLength={120} required />
                </Campo>
                <Campo rotulo="Login" ajuda="Só letras sem acento, números, ponto, _ ou -.">
                  <Entrada name="login" autoCapitalize="none" spellCheck={false} autoComplete="off" maxLength={40} required />
                </Campo>
                <EscolhaPapel />
              </Formulario>
            </Janela>
          </div>
        }
      >
        Usuários
      </Titulo>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {usuarios.map((u) => {
          const { tom, texto } = situacao(u);
          return (
            <li key={u.id}>
              <Link href={`/administracao/usuarios/${u.id}`} className="group flex h-full flex-col gap-5 rounded-xl bg-cartao p-5 hover:bg-realce">
                <span className="flex items-center gap-3.5">
                  <Avatar nome={u.nome} apagado={!u.ativo} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-lg font-medium underline-offset-4 group-hover:underline">{u.nome}</span>
                    <span className="block truncate font-mono text-[13px] text-suave">{u.login}</span>
                  </span>
                </span>
                <span className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
                  <span className="flex gap-2">
                    <span className="rounded-full border border-controle px-2.5 py-0.5">{DESCRICAO_PAPEIS[u.papel].rotulo}</span>
                    {u.sid && <span className="rounded-full border border-controle px-2.5 py-0.5">AD</span>}
                  </span>
                  <span className="flex items-center gap-2">
                    <Ponto tom={tom} />
                    {texto}
                  </span>
                </span>
                <span className="border-t border-linha pt-3 text-sm text-suave">
                  {u.ultimoAcessoEm ? `Último acesso em ${dia(u.ultimoAcessoEm)}, às ${hora(u.ultimoAcessoEm)}` : "Nunca entrou"}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
