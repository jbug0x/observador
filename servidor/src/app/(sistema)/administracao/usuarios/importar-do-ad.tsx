"use client";

import { startTransition, useActionState, type ReactNode } from "react";
import { Formulario } from "@/components/formulario";
import { BOTAO_DISCRETO, Campo, Entrada } from "@/components/ui";
import { acaoImportar, acaoProcurarNoAd } from "./acoes";

/** Primeiro procura no AD, depois escolhe a pessoa e o papel, que vem em children. */
export function ImportarDoAd({ children }: { children: ReactNode }) {
  const [{ erro, pessoas }, procurar, pendente] = useActionState(acaoProcurarNoAd, {});
  return (
    <div className="space-y-6">
      <form
        action={procurar}
        // Mantém o que foi digitado, para procurar outra pessoa em seguida.
        onSubmit={(e) => {
          e.preventDefault();
          const dados = new FormData(e.currentTarget);
          startTransition(() => procurar(dados));
        }}
        className="space-y-4"
      >
        <p className="text-suave">A busca usa a sua conta do Windows. A senha não é guardada.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Seu login do Windows">
            <Entrada name="login" autoCapitalize="none" spellCheck={false} autoComplete="off" required />
          </Campo>
          <Campo rotulo="Sua senha do Windows">
            <Entrada name="senha" type="password" autoComplete="off" required />
          </Campo>
        </div>
        <Campo rotulo="Quem você procura?" ajuda="Começo do nome ou do login.">
          <Entrada name="texto" autoComplete="off" minLength={2} maxLength={100} required />
        </Campo>
        <button type="submit" disabled={pendente} className={BOTAO_DISCRETO}>
          {pendente ? "Procurando…" : "Procurar"}
        </button>
        <div aria-live="polite">
          {erro && <p className="text-falha">{erro}</p>}
          {pessoas?.length === 0 && <p className="text-suave">Ninguém encontrado entre as contas ativas.</p>}
        </div>
      </form>
      {pessoas && pessoas.length > 0 && (
        <Formulario acao={acaoImportar.bind(null, pessoas)} botao="Importar">
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Pessoa</legend>
            <div className="max-h-64 divide-y divide-linha overflow-y-auto rounded-lg border border-linha">
              {pessoas.map((p) => (
                <label key={p.sid} className="flex min-h-11 items-center gap-3 px-3 py-2 has-enabled:cursor-pointer has-enabled:hover:bg-realce">
                  <input type="radio" name="sid" value={p.sid} disabled={p.jaImportada} required className="size-4 shrink-0 accent-ok" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{p.nome}</span>
                    <span className="block truncate font-mono text-[13px] text-suave">{p.login}</span>
                  </span>
                  {p.jaImportada && <span className="text-sm text-suave">Já importada</span>}
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-sm text-suave">Aparecem até 20 pessoas. Se faltar alguém, digite mais do nome.</p>
          </fieldset>
          {children}
        </Formulario>
      )}
    </div>
  );
}
