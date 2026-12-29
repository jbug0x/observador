"use client";

import { useEffect, useState } from "react";
import type { FiltroAoVivo, Parte } from "@/lib/ao-vivo";

const ESPERA_DA_DIGITACAO_MS = 300;

/** Filtro da tela, guardado no endereço para sobreviver a um recarregamento. */
export function useFiltro(inicial: FiltroAoVivo, so?: Parte) {
  const [filtro, setFiltro] = useState(inicial);
  const [q, setQ] = useState(inicial.q);
  useEffect(() => {
    const relogio = setTimeout(() => setQ(filtro.q.trim()), ESPERA_DA_DIGITACAO_MS);
    return () => clearTimeout(relogio);
  }, [filtro.q]);

  const busca = new URLSearchParams();
  // Na tela de um servidor, ele já está no caminho.
  if (filtro.servidor && !so) busca.set("servidor", String(filtro.servidor));
  if (filtro.periodo !== "24h") busca.set("periodo", filtro.periodo);
  if (filtro.tipo) busca.set("tipo", filtro.tipo);
  if (q) busca.set("q", q);
  const visivel = busca.toString();
  useEffect(() => {
    window.history.replaceState(null, "", visivel ? `?${visivel}` : window.location.pathname);
  }, [visivel]);
  if (so) busca.set("so", so);
  if (so && filtro.servidor) busca.set("servidor", String(filtro.servidor));

  return { filtro, consulta: busca.toString(), mudar: (parte: Partial<FiltroAoVivo>) => setFiltro((f) => ({ ...f, ...parte })) };
}
