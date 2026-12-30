import Link from "next/link";
import { acaoSair } from "@/app/login/acoes";
import { Atualizar } from "@/components/atualizar";
import { Marca } from "@/components/marca";
import { Menu, type ItemDoMenu } from "@/components/menu";
import { Ponto } from "@/components/ui";
import { obterBd } from "@/db";
import { situacaoRecente } from "@/lib/ao-vivo";
import { exigirUsuario } from "@/lib/auth";
import { lerConfiguracoes } from "@/lib/configuracoes";
import { DESCRICAO_PAPEIS, pode, type Permissao } from "@/lib/papeis";
import { tomDoServidor } from "@/lib/situacao";

const MENU: { titulo?: string; itens: (ItemDoMenu & { permissao: Permissao })[] }[] = [
  {
    itens: [
      { endereco: "/", rotulo: "Painel", icone: "painel", permissao: "painel" },
      { endereco: "/logs", rotulo: "Logs", icone: "logs", permissao: "bloqueios" },
      { endereco: "/servidores", rotulo: "Servidores", icone: "servidores", permissao: "servidores" },
    ],
  },
  {
    titulo: "Administração",
    itens: [
      { endereco: "/administracao/registros", rotulo: "Registros de acesso", icone: "registros", permissao: "registros" },
      { endereco: "/administracao/usuarios", rotulo: "Usuários", icone: "usuarios", permissao: "administrar" },
      { endereco: "/administracao/configuracoes", rotulo: "Configurações", icone: "configuracoes", permissao: "administrar" },
    ],
  },
  { titulo: "Suporte", itens: [{ endereco: "/ajuda", rotulo: "Ajuda", icone: "ajuda", permissao: "painel" }] },
];

async function SituacaoLateral() {
  const situacao = await situacaoRecente(obterBd());
  if (situacao.length === 0) return null;
  return (
    <div className="hidden min-h-0 lg:block">
      <p className="px-2.5 pb-1 text-[13px] text-suave">Situação dos servidores</p>
      <ul className="max-h-[30vh] overflow-y-auto p-0.5">
        {situacao.map((s) => (
          <li key={s.id}>
            <Link href={`/servidores/${s.id}`} className="flex min-h-8 items-center gap-2.5 rounded px-2.5 hover:bg-realce">
              <span className="grid w-4 place-items-center">
                <Ponto tom={tomDoServidor(s)} />
              </span>
              <span className="min-w-0 truncate">{s.nome}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function LayoutSistema({ children }: { children: React.ReactNode }) {
  const usuario = await exigirUsuario();
  const { nomeOrganizacao } = await lerConfiguracoes(obterBd());
  const grupos = usuario.trocarSenha
    ? []
    : MENU.map(({ titulo, itens }) => ({
        titulo,
        itens: itens.filter((i) => pode(usuario.papel, i.permissao)).map(({ endereco, rotulo, icone }) => ({ endereco, rotulo, icone })),
      })).filter((g) => g.itens.length > 0);
  return (
    <div className="lg:flex">
      <aside className="flex flex-col gap-2 border-b border-linha bg-cartao px-3 py-2 lg:sticky lg:top-0 lg:h-dvh lg:w-58 lg:shrink-0 lg:gap-5 lg:border-r lg:border-b-0 lg:py-4">
        <div className="flex items-center justify-between gap-3 lg:contents">
          <div className="min-w-0 px-2.5 lg:py-1">
            <Marca organizacao={nomeOrganizacao} />
          </div>
          <div className="flex min-w-0 items-center gap-1 lg:order-last lg:mt-auto lg:border-t lg:border-linha lg:pt-3">
            <Link href="/conta" className="min-w-0 flex-1 rounded px-2.5 py-1 hover:bg-realce" title="Sua conta">
              <span className="block truncate font-medium">{usuario.nome}</span>
              <span className="block text-[13px] text-suave">{DESCRICAO_PAPEIS[usuario.papel].rotulo}</span>
            </Link>
            <form action={acaoSair}>
              <button className="min-h-11 rounded px-2.5 hover:bg-realce">Sair</button>
            </form>
          </div>
        </div>
        {grupos.length > 0 && <Menu grupos={grupos} />}
        {!usuario.trocarSenha && pode(usuario.papel, "servidores") && <SituacaoLateral />}
      </aside>
      <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
        <div className="mx-auto max-w-[90rem]">{children}</div>
      </main>
      {!usuario.trocarSenha && <Atualizar />}
    </div>
  );
}
