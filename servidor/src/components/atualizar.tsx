"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

const INTERVALO_MS = 60_000;
// Só telas de acompanhamento: as outras têm formulário.
const acompanha = (caminho: string) => caminho === "/" || caminho.startsWith("/servidores");

/** Mantém em dia o que não vem ao vivo: menu, discos e serviços. Com a aba escondida, espera ela voltar. */
export function Atualizar() {
  const caminho = usePathname();
  const { refresh } = useRouter();
  useEffect(() => {
    if (!acompanha(caminho)) return;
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
