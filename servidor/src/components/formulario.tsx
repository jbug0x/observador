"use client";

import { startTransition, useActionState, type ReactNode } from "react";
import type { EstadoForm } from "@/lib/acoes";
import { BOTAO_DISCRETO, BOTAO_PRINCIPAL } from "./ui";

function Segredo({ rotulo, valor, children }: { rotulo: string; valor: string; children: ReactNode }) {
  return (
    <div className="mt-2 rounded border border-alerta bg-fundo-alerta p-3">
      <p className="font-medium">{rotulo}</p>
      <code className="my-1 block font-mono text-base wrap-anywhere select-all">{valor}</code>
      <p>{children}</p>
    </div>
  );
}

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
      <div aria-live="polite" className="empty:-mt-4">
        {estado.erro && <p className="text-falha">{estado.erro}</p>}
        {estado.sucesso && <p className="text-ok">{estado.sucesso}</p>}
        {estado.segredo && (
          <Segredo rotulo="Senha temporária" valor={estado.segredo}>
            Anote agora, ela não será mostrada de novo. A pessoa cria a própria senha no primeiro acesso.
          </Segredo>
        )}
        {estado.token && (
          <Segredo rotulo="Token do agente" valor={estado.token}>
            Copie agora, ele não será mostrado de novo. O instalador do agente pede este token.
          </Segredo>
        )}
      </div>
    </form>
  );
}
