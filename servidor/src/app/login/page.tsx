import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Formulario } from "@/components/formulario";
import { Marca } from "@/components/marca";
import { Campo, Entrada, Titulo } from "@/components/ui";
import { adConfigurado } from "@/lib/ad";
import { usuarioAtual } from "@/lib/auth";
import { acaoEntrar } from "./acoes";

export const metadata: Metadata = { title: "Entrar" };

export default async function PaginaLogin() {
  if (await usuarioAtual()) redirect("/");
  const comAd = adConfigurado();
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-12">
      <div className="mb-10">
        <Marca />
      </div>
      <Titulo
        descricao={
          comAd
            ? "Use o login e a senha do Windows, ou o login criado pelo administrador do Observador."
            : "Use o login criado pelo administrador do Observador."
        }
      >
        Entrar
      </Titulo>
      <Formulario acao={acaoEntrar} botao="Entrar">
        <Campo rotulo="Login">
          <Entrada name="login" autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus />
        </Campo>
        <Campo rotulo="Senha">
          <Entrada name="senha" type="password" autoComplete="current-password" required />
        </Campo>
      </Formulario>
      <p className="mt-8 text-sm text-suave">
        {comAd ? "Esqueceu a senha? A do Windows é com o suporte. A do Observador, com um administrador." : "Esqueceu a senha? Peça a um administrador para criar uma nova."}
      </p>
    </main>
  );
}
