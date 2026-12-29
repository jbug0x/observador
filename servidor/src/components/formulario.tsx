"use client";

import { startTransition, useActionState, type ReactNode } from "react";
import type { EstadoForm } from "@/lib/acoes";
import { BOTAO_DISCRETO, BOTAO_PRINCIPAL } from "./ui";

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
        className={discreto ? BOTAO_DISCRETO : BOTAO_PRINCIPAL}
      >
        {pendente ? "Aguarde…" : botao}
      </button>
      <div aria-live="polite">
        {estado.erro && <p className="text-falha">{estado.erro}</p>}
        {estado.sucesso && <p className="text-ok">{estado.sucesso}</p>}
        {estado.segredo && (
          <p className="mt-2 rounded-lg bg-fundo-alerta p-4 text-alerta">
            Senha temporária: <code className="font-mono text-lg text-texto select-all">{estado.segredo}</code>
            <span className="mt-1 block text-sm text-texto">
              Anote agora, ela não será mostrada de novo. A pessoa cria a própria senha no primeiro acesso.
            </span>
          </p>
        )}
      </div>
    </form>
  );
}
