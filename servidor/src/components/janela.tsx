"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { BOTAO_DISCRETO, BOTAO_PRINCIPAL } from "./ui";

/** Janela por cima da tela. Fecha com Esc, no botão ou clicando fora. */
export function JanelaAberta({ titulo, larga, fechar, children }: { titulo: string; larga?: boolean; fechar: () => void; children: ReactNode }) {
  const janela = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const atual = janela.current;
    atual?.showModal();
    return () => atual?.close();
  }, []);
  return (
    <dialog
      ref={janela}
      aria-label={titulo}
      onCancel={fechar}
      // Só o fundo escuro é o próprio dialog: o conteúdo está na div.
      onMouseDown={(e) => larga && e.target === e.currentTarget && fechar()}
      className={`m-auto max-h-[92dvh] overflow-y-auto rounded-2xl bg-cartao text-left text-texto backdrop:bg-black/70 ${larga ? "w-[min(64rem,calc(100vw-1rem))] max-w-none" : "w-[min(34rem,calc(100vw-2rem))]"}`}
    >
      <div className="p-5 sm:p-6">
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 className="min-w-0 text-2xl font-normal tracking-tight wrap-anywhere">{titulo}</h2>
          <button type="button" className="min-h-11 rounded-lg px-3 text-sm hover:bg-realce" onClick={fechar}>
            Fechar
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** Botão que abre uma janela. */
export function Janela({ botao, titulo, discreto, children }: { botao: string; titulo: string; discreto?: boolean; children: ReactNode }) {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <button type="button" className={discreto ? BOTAO_DISCRETO : BOTAO_PRINCIPAL} onClick={() => setAberta(true)}>
        {botao}
      </button>
      {aberta && (
        <JanelaAberta titulo={titulo} fechar={() => setAberta(false)}>
          {children}
        </JanelaAberta>
      )}
    </>
  );
}
