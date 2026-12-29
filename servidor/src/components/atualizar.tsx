"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

const INTERVALO_MS = 60_000;
// Só telas de acompanhamento. As demais registram a consulta ou têm formulário.
const TELAS = ["/", "/servidores"];

/** Mantém em dia a tela que fica aberta. Com a aba escondida, espera ela voltar. */
export function Atualizar() {
  const caminho = usePathname();
  const { refresh } = useRouter();
  useEffect(() => {
    if (!TELAS.includes(caminho)) return;
    let ultima = Date.now();
    const conferir = () => {
      if (document.hidden || Date.now() - ultima < INTERVALO_MS) return;
      ultima = Date.now();
      refresh();
    };
    const relogio = setInterval(conferir, 5_000);
    document.addEventListener("visibilitychange", conferir);
    return () => {
      clearInterval(relogio);
      document.removeEventListener("visibilitychange", conferir);
    };
  }, [caminho, refresh]);
  return null;
}
