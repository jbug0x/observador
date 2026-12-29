"use client";

import { startTransition, useActionState, type ReactNode } from "react";
import type { EstadoForm } from "@/lib/acoes";

/** Formulário ligado a uma Server Action. Com erro, mantém o que foi digitado. */
export function Formulario({
  acao,
  botao,
  discreto = false,
  children,
}: {
  acao: (estado: EstadoForm, dados: FormData) => Promise<EstadoForm>;
  botao: string;
  discreto?: boolean;
  children?: ReactNode;
}) {
  const [estado, executar, pendente] = useActionState(acao, {});
  return (
    <form
      // Usado só sem JavaScript; garante o envio por POST.
      action={executar}
      onSubmit={(e) => {
        e.preventDefault();
        const dados = new FormData(e.currentTarget);
        startTransition(() => executar(dados));
      }}
      className="space-y-4"
    >
      {children}
      <button
        type="submit"
        disabled={pendente}
        className={`rounded-md px-4 py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:opacity-60 ${
          discreto ? "border border-slate-400 bg-white hover:bg-slate-100" : "bg-teal-800 text-white hover:bg-teal-900"
        }`}
      >
        {pendente ? "Aguarde…" : botao}
      </button>
      <div aria-live="polite">
        {estado.erro && <p className="text-red-800">{estado.erro}</p>}
        {estado.sucesso && <p className="text-teal-900">{estado.sucesso}</p>}
        {estado.segredo && (
          <p className="mt-2 rounded-md border border-amber-400 bg-amber-50 p-3">
            Senha temporária: <code className="font-mono text-lg select-all">{estado.segredo}</code>
            <span className="mt-1 block text-sm">
              Anote agora, ela não será mostrada de novo. A pessoa cria a própria senha no primeiro acesso.
            </span>
          </p>
        )}
      </div>
    </form>
  );
}
