import Link from "next/link";
import { acaoSair } from "@/app/login/acoes";
import { exigirUsuario } from "@/lib/auth";
import { DESCRICAO_PAPEIS, pode, type Permissao } from "@/lib/papeis";

const MENU: { endereco: string; rotulo: string; permissao: Permissao }[] = [
  { endereco: "/", rotulo: "Painel", permissao: "painel" },
  { endereco: "/bloqueios", rotulo: "Bloqueios", permissao: "bloqueios" },
  { endereco: "/servidores", rotulo: "Servidores", permissao: "servidores" },
  { endereco: "/administracao/registros", rotulo: "Registros de acesso", permissao: "registros" },
  { endereco: "/administracao/usuarios", rotulo: "Usuários", permissao: "administrar" },
];

export default async function LayoutSistema({ children }: { children: React.ReactNode }) {
  const usuario = await exigirUsuario();
  const itens = usuario.trocarSenha ? [] : MENU.filter((item) => pode(usuario.papel, item.permissao));
  return (
    <>
      <header className="bg-teal-950 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <span className="text-lg font-semibold">Observador</span>
          <nav aria-label="Principal" className="flex flex-wrap gap-x-5 gap-y-1">
            {itens.map((item) => (
              <Link key={item.endereco} href={item.endereco} className="underline-offset-4 hover:underline">
                {item.rotulo}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-4 text-sm">
            <Link href="/conta" className="underline-offset-4 hover:underline">
              {usuario.nome} ({DESCRICAO_PAPEIS[usuario.papel].rotulo})
            </Link>
            <form action={acaoSair}>
              <button className="underline-offset-4 hover:underline">Sair</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </>
  );
}
