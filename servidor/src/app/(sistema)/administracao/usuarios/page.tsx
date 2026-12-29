import type { Metadata } from "next";
import Link from "next/link";
import { Formulario } from "@/components/formulario";
import { Campo, Entrada, Secao, Tabela, Titulo } from "@/components/ui";
import { obterBd } from "@/db";
import { exigir } from "@/lib/auth";
import { dataHora } from "@/lib/datas";
import { DESCRICAO_PAPEIS } from "@/lib/papeis";
import { listarUsuarios } from "@/lib/usuarios";
import { acaoCriar } from "./acoes";
import { EscolhaPapel } from "./escolha-papel";

export const metadata: Metadata = { title: "Usuários" };

export default async function PaginaUsuarios() {
  await exigir("administrar");
  const usuarios = await listarUsuarios(obterBd());
  return (
    <>
      <Titulo>Usuários</Titulo>
      <div className="mb-10">
        <Tabela colunas={["Nome", "Login", "Papel", "Situação", "Último acesso"]}>
          {usuarios.map((u) => (
            <tr key={u.id}>
              <td>
                <Link href={`/administracao/usuarios/${u.id}`} className="font-medium text-teal-900 underline">
                  {u.nome}
                </Link>
              </td>
              <td>{u.login}</td>
              <td>{DESCRICAO_PAPEIS[u.papel].rotulo}</td>
              <td>{!u.ativo ? "Desativado" : u.trocarSenha ? "Aguardando primeira senha" : "Ativo"}</td>
              <td className="whitespace-nowrap">{u.ultimoAcessoEm ? dataHora(u.ultimoAcessoEm) : "Nunca entrou"}</td>
            </tr>
          ))}
        </Tabela>
      </div>
      <Secao titulo="Novo usuário">
        <Formulario acao={acaoCriar} botao="Criar usuário">
          <Campo rotulo="Nome">
            <Entrada name="nome" maxLength={120} required />
          </Campo>
          <Campo rotulo="Login" ajuda="Só letras sem acento, números, ponto, _ ou -.">
            <Entrada name="login" autoCapitalize="none" spellCheck={false} autoComplete="off" maxLength={40} required />
          </Campo>
          <EscolhaPapel />
        </Formulario>
      </Secao>
    </>
  );
}
