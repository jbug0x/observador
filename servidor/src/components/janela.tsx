"use client";

import { useRef, type ReactNode } from "react";
import { BOTAO_PRINCIPAL } from "./ui";

/** Botão que abre uma janela por cima da tela. Fecha com Esc ou no botão. */
export function Janela({ botao, titulo, children }: { botao: string; titulo: string; children: ReactNode }) {
  const janela = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={BOTAO_PRINCIPAL} onClick={() => janela.current?.showModal()}>
        {botao}
      </button>
      <dialog ref={janela} aria-label={titulo} className="m-auto max-h-[90dvh] w-[min(34rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl bg-cartao p-6 text-texto backdrop:bg-black/70">
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 className="text-2xl font-normal tracking-tight">{titulo}</h2>
          <button type="button" className="min-h-11 rounded-lg px-3 text-sm hover:bg-realce" onClick={() => janela.current?.close()}>
            Fechar
          </button>
        </div>
        {children}
      </dialog>
    </>
  );
}
