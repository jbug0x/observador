"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { JanelaDeAnalise } from "@/components/ao-vivo/analise";
import { LinhaDoEvento, ListaDeEventos } from "@/components/ao-vivo/evento";
import { BOTAO_DISCRETO, QUADRO } from "@/components/ui";
import { escreverFiltro, type FiltroDoLog } from "@/lib/busca";
import type { EventoDaLista } from "@/lib/eventos";

export function Resultados({ consulta, filtro, iniciais, temMais }: { consulta: string; filtro: FiltroDoLog; iniciais: EventoDaLista[]; temMais: boolean }) {
  const { push } = useRouter();
  const [antigos, setAntigos] = useState<EventoDaLista[]>([]);
  const [estado, setEstado] = useState<"pronto" | "buscando" | "falhou" | "fim">("pronto");
  const [analise, setAnalise] = useState<string | null>(null);

  const chaves = new Set(iniciais.map((e) => e.chave));
  const eventos = [...iniciais, ...antigos.filter((e) => !chaves.has(e.chave))];

  async function carregar() {
    setEstado("buscando");
    try {
      const r = await fetch(`/api/logs?${consulta}&antes=${eventos.at(-1)!.em}`, { cache: "no-store" });
      if (r.status === 401) window.location.reload();
      if (!r.ok) throw new Error(String(r.status));
      const recebidos: EventoDaLista[] = (await r.json()).eventos;
      const tinha = new Set(eventos.map((e) => e.chave));
      const novos = recebidos.filter((e) => !tinha.has(e.chave));
      setAntigos((a) => [...a, ...novos]);
      setEstado(novos.length === 0 ? "fim" : "pronto");
    } catch {
      setEstado("falhou");
    }
  }

  if (eventos.length === 0) return <p className={`${QUADRO} p-4 text-suave`}>Nada encontrado com este filtro. Tente um período maior ou menos condições.</p>;
  return (
    <>
      <div className={`${QUADRO} overflow-hidden`}>
        <ListaDeEventos>
          {eventos.map((e) => (
            <LinhaDoEvento key={e.chave} evento={e} analisar={setAnalise} />
          ))}
        </ListaDeEventos>
      </div>
      {temMais && estado !== "fim" && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" disabled={estado === "buscando"} onClick={carregar} className={BOTAO_DISCRETO}>
            {estado === "buscando" ? "Buscando…" : "Carregar mais antigos"}
          </button>
          {estado === "falhou" && <p className="text-alerta">Não foi possível buscar. Tente de novo.</p>}
        </div>
      )}
      {analise && (
        <JanelaDeAnalise
          conta={analise}
          periodoInicial={filtro.periodo === "24h" || filtro.periodo === "7d" ? filtro.periodo : "30d"}
          abrir={setAnalise}
          filtrar={(conta) => push(`/logs?${escreverFiltro({ ...filtro, conta })}`)}
        />
      )}
    </>
  );
}
