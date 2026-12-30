import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Formulario } from "@/components/formulario";
import { Marca } from "@/components/marca";
import { Campo, Entrada, QUADRO } from "@/components/ui";
import { obterBd } from "@/db";
import { adConfigurado } from "@/lib/ad";
import { usuarioAtual } from "@/lib/auth";
import { lerConfiguracoes } from "@/lib/configuracoes";
import { acaoEntrar } from "./acoes";

export const metadata: Metadata = { title: "Entrar" };

export default async function PaginaLogin() {
  if (await usuarioAtual()) redirect("/");
  const { nomeOrganizacao } = await lerConfiguracoes(obterBd());
  const comAd = adConfigurado();
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-4 py-12">
      <div className="mb-5">
        <Marca organizacao={nomeOrganizacao} />
      </div>
      <div className={`${QUADRO} p-6`}>
        <h1 className="text-lg font-semibold">Entrar</h1>
        <p className="mt-1 mb-5 text-suave">
          {comAd ? "Use o login do Windows ou o criado por um administrador do Observador." : "Use o login criado por um administrador do Observador."}
        </p>
        <Formulario acao={acaoEntrar} botao="Entrar">
          <Campo rotulo="Login">
            <Entrada name="login" autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus />
          </Campo>
          <Campo rotulo="Senha">
            <Entrada name="senha" type="password" autoComplete="current-password" required />
          </Campo>
        </Formulario>
      </div>
      <p className="mt-4 text-[13px] text-suave">
        {comAd ? "Esqueceu a senha? A do Windows é com o suporte. A do Observador, com um administrador." : "Esqueceu a senha? Peça a um administrador para criar uma nova."}
      </p>
    </main>
  );
}
