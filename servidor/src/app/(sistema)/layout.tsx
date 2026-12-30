import Link from "next/link";
import { acaoSair } from "@/app/login/acoes";
import { Atualizar } from "@/components/atualizar";
import { Marca } from "@/components/marca";
import { Menu, type ItemDoMenu } from "@/components/menu";
import { Ponto, Rotulo } from "@/components/ui";
import { obterBd } from "@/db";
import { situacaoRecente } from "@/lib/ao-vivo";
import { exigirUsuario } from "@/lib/auth";
import { DESCRICAO_PAPEIS, pode, type Permissao } from "@/lib/papeis";
import { tomDoServidor } from "@/lib/situacao";

const MENU: (ItemDoMenu & { permissao: Permissao })[] = [
  { endereco: "/", rotulo: "Painel", icone: "painel", permissao: "painel" },
  { endereco: "/logs", rotulo: "Logs", icone: "logs", permissao: "bloqueios" },
  { endereco: "/servidores", rotulo: "Servidores", icone: "servidores", permissao: "servidores" },
  { endereco: "/administracao/registros", rotulo: "Registros de acesso", icone: "registros", permissao: "registros" },
  { endereco: "/administracao/usuarios", rotulo: "Usuários", icone: "usuarios", permissao: "administrar" },
];

async function SituacaoLateral() {
  const situacao = await situacaoRecente(obterBd());
  return (
    <ul className="hidden max-h-[40vh] flex-col overflow-y-auto border-l border-linha lg:-mt-5 lg:ml-5 lg:flex">
      {situacao.map((s) => (
        <li key={s.id}>
          <Link href={`/servidores/${s.id}`} className="flex min-h-10 items-center gap-2.5 rounded-r-lg px-3 text-sm hover:bg-realce">
            <Ponto tom={tomDoServidor(s)} />
            <span className="min-w-0 truncate">{s.nome}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function LayoutSistema({ children }: { children: React.ReactNode }) {
  const usuario = await exigirUsuario();
  const itens = usuario.trocarSenha ? [] : MENU.filter((item) => pode(usuario.papel, item.permissao));
  return (
    <div className="lg:flex">
      <aside className="flex flex-col gap-3 bg-lateral p-3 lg:sticky lg:top-0 lg:h-dvh lg:w-60 lg:shrink-0 lg:gap-7 lg:px-3.5 lg:py-6">
        <div className="px-3 py-1">
          <Marca />
        </div>
        {itens.length > 0 && <Menu itens={itens.map(({ endereco, rotulo, icone }) => ({ endereco, rotulo, icone }))} />}
        {!usuario.trocarSenha && pode(usuario.papel, "servidores") && <SituacaoLateral />}
        <div className="flex items-center gap-3 border-t border-linha px-3 pt-2 lg:mt-auto lg:pt-4">
          <Link href="/conta" className="min-w-0 flex-1 rounded underline-offset-4 hover:underline" title={usuario.sid ? "Sua conta" : "Trocar senha"}>
            <span className="block truncate text-sm">{usuario.nome}</span>
            <Rotulo>{DESCRICAO_PAPEIS[usuario.papel].rotulo}</Rotulo>
          </Link>
          <form action={acaoSair}>
            <button className="min-h-11 rounded-lg px-2.5 text-sm hover:bg-realce">Sair</button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-7 sm:px-8 lg:px-10 lg:py-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
      {!usuario.trocarSenha && <Atualizar />}
    </div>
  );
}
