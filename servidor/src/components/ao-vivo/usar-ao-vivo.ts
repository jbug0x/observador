"use client";

import { useCallback, useEffect, useReducer } from "react";
import type { DadosAoVivo } from "@/lib/ao-vivo";
import type { EventoDaLista } from "@/lib/eventos";

const RITMO_MS = 1_000;
const MAXIMO_NA_TELA = 2_000;

type Estado = Omit<DadosAoVivo, "eventos" | "marca"> & {
  consulta: string;
  eventos: EventoDaLista[];
  /** Os que acabaram de chegar, para piscar uma vez. */
  novos: ReadonlySet<string>;
  conectado: boolean;
  /** Não há mais antigos para carregar. */
  fim: boolean;
};
type Acao =
  | { tipo: "dados"; consulta: string; dados: DadosAoVivo }
  | { tipo: "antigos"; consulta: string; eventos: EventoDaLista[] }
  | { tipo: "caiu" };

/** O servidor manda sempre o trecho mais recente inteiro; dele para trás vale o que a tela já tinha. */
function emendar(recentes: EventoDaLista[], anteriores: EventoDaLista[]) {
  const ultimo = recentes.at(-1);
  if (!ultimo) return recentes;
  const chaves = new Set(recentes.map((e) => e.chave));
  return [...recentes, ...anteriores.filter((e) => e.em <= ultimo.em && !chaves.has(e.chave))].slice(0, MAXIMO_NA_TELA);
}

function reduzir(estado: Estado, acao: Acao): Estado {
  if (acao.tipo === "caiu") return { ...estado, conectado: false };
  if (acao.tipo === "antigos") {
    if (acao.consulta !== estado.consulta) return estado;
    const eventos = emendar(estado.eventos, acao.eventos);
    return { ...estado, eventos, novos: new Set(), fim: eventos.length === estado.eventos.length };
  }
  const { eventos: recebidos, coleta, servidores, resumo } = acao.dados;
  const comum = { coleta, servidores, resumo, consulta: acao.consulta, conectado: true };
  if (acao.consulta !== estado.consulta) return { ...comum, eventos: recebidos ?? [], novos: new Set(), fim: false };
  if (!recebidos) return { ...estado, ...comum };
  const tinha = new Set(estado.eventos.map((e) => e.chave));
  return {
    ...estado,
    ...comum,
    eventos: emendar(recebidos, estado.eventos),
    novos: new Set(recebidos.filter((e) => !tinha.has(e.chave)).map((e) => e.chave)),
  };
}

async function pedir(consulta: string, sinal?: AbortSignal) {
  const r = await fetch(`/api/ao-vivo?${consulta}`, { cache: "no-store", signal: sinal });
  if (r.status === 401) window.location.reload(); // a sessão acabou: a página leva ao login
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** Pergunta as novidades a cada segundo. Com a aba escondida, espera. */
export function useAoVivo(consulta: string, inicial: DadosAoVivo) {
  const [estado, despachar] = useReducer(reduzir, null, () => ({
    ...inicial,
    eventos: inicial.eventos ?? [],
    consulta,
    novos: new Set<string>(),
    conectado: true,
    fim: false,
  }));

  useEffect(() => {
    const controle = new AbortController();
    let relogio: ReturnType<typeof setTimeout>;
    let marca = "";
    const passo = async () => {
      let espera = RITMO_MS;
      if (!document.hidden) {
        const inicio = performance.now();
        try {
          const dados: DadosAoVivo = await pedir(`${consulta}&marca=${marca}`, controle.signal);
          marca = dados.marca;
          despachar({ tipo: "dados", consulta, dados });
        } catch {
          if (controle.signal.aborted) return;
          despachar({ tipo: "caiu" });
        }
        // Consulta demorada abre mais espaço até a próxima, para não sobrecarregar o servidor.
        espera = Math.max(RITMO_MS, (performance.now() - inicio) * 3);
      }
      if (!controle.signal.aborted) relogio = setTimeout(passo, espera);
    };
    void passo();
    return () => {
      controle.abort();
      clearTimeout(relogio);
    };
  }, [consulta]);

  const ultimo = estado.eventos.at(-1)?.em;
  const maisAntigos = useCallback(async () => {
    if (!ultimo) return;
    try {
      const { eventos } = await pedir(`${consulta}&antes=${ultimo}`);
      despachar({ tipo: "antigos", consulta, eventos });
    } catch {
      despachar({ tipo: "caiu" });
    }
  }, [consulta, ultimo]);

  return { ...estado, carregando: estado.consulta !== consulta, maisAntigos };
}
