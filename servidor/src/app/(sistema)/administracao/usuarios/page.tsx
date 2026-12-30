import type { Metadata } from "next";
import { Formulario } from "@/components/formulario";
import { Janela } from "@/components/janela";
import { Campo, Dado, Elo, Entrada, Situacao, Tabela, Titulo, type Tom } from "@/components/ui";
import { obterBd } from "@/db";
import { adConfigurado } from "@/lib/ad";
import { exigir } from "@/lib/auth";
import { dataHora } from "@/lib/datas";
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
        ajuda="papeis"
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
      <Tabela colunas={["Nome", "Login", "Papel", "Senha", "Situação", "Último acesso"]}>
        {usuarios.map((u) => {
          const { tom, texto } = situacao(u);
          return (
            <tr key={u.id}>
              <td>
                <Elo href={`/administracao/usuarios/${u.id}`} className="font-medium text-acao">
                  {u.nome}
                </Elo>
              </td>
              <td>{u.login}</td>
              <td>{DESCRICAO_PAPEIS[u.papel].rotulo}</td>
              <td>{u.sid ? "Do Windows" : "Do Observador"}</td>
              <td className="whitespace-nowrap">
                <Situacao tom={tom}>{texto}</Situacao>
              </td>
              <Dado vazio="Nunca entrou">{u.ultimoAcessoEm && dataHora(u.ultimoAcessoEm)}</Dado>
            </tr>
          );
        })}
      </Tabela>
    </>
  );
}
