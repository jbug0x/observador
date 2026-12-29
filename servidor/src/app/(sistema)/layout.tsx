import Link from "next/link";
import { acaoSair } from "@/app/login/acoes";
import { Atualizar } from "@/components/atualizar";
import { Marca } from "@/components/marca";
import { Menu, type ItemDoMenu } from "@/components/menu";
import { Ponto, Rotulo } from "@/components/ui";
import { obterBd } from "@/db";
import { exigirUsuario } from "@/lib/auth";
import { dia, hora } from "@/lib/datas";
import { DESCRICAO_PAPEIS, pode, type Permissao } from "@/lib/papeis";
import { inicioDoPeriodo } from "@/lib/periodos";
import { lerSituacao, tomDoServidor } from "@/lib/situacao";

const MENU: (ItemDoMenu & { permissao: Permissao })[] = [
  { endereco: "/", rotulo: "Painel", icone: "painel", permissao: "painel" },
  { endereco: "/bloqueios", rotulo: "Bloqueios", icone: "bloqueios", permissao: "bloqueios" },
  { endereco: "/servidores", rotulo: "Servidores", icone: "servidores", permissao: "servidores" },
  { endereco: "/administracao/registros", rotulo: "Registros de acesso", icone: "registros", permissao: "registros" },
  { endereco: "/administracao/usuarios", rotulo: "Usuários", icone: "usuarios", permissao: "administrar" },
];

async function SituacaoLateral() {
  const situacao = await lerSituacao(obterBd(), inicioDoPeriodo("7d"));
  if (situacao.length === 0) return null;
  const ontem = inicioDoPeriodo("24h").getTime();
  return (
    <section className="hidden min-h-0 flex-col gap-1 lg:flex">
      <h2 className="px-3 pb-1">
        <Rotulo>Último sinal</Rotulo>
      </h2>
      <ul className="overflow-y-auto">
        {situacao.map((s) => (
          <li key={s.id} className="flex items-center gap-2.5 px-3 py-1.5 text-sm">
            <Ponto tom={tomDoServidor(s)} />
            <span className="min-w-0 flex-1 truncate">{s.nome}</span>
            <span className="font-mono text-xs text-suave">
              {!s.ultimoSinalEm ? "nunca" : s.ultimoSinalEm.getTime() > ontem ? hora(s.ultimoSinalEm) : dia(s.ultimoSinalEm)}
            </span>
          </li>
        ))}
      </ul>
    </section>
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
          <Link href="/conta" className="min-w-0 flex-1 rounded underline-offset-4 hover:underline" title="Trocar senha">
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
