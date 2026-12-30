"use client";

import { useEffect, useState, type ReactNode } from "react";
import { BOTAO_DISCRETO, Ponto } from "@/components/ui";
import type { EventoAberto, EventoDaLista } from "@/lib/eventos";

function Pares({ itens }: { itens: [string, string][] }) {
  return (
    <dl className="grid gap-x-8 @4xl:grid-cols-2">
      {itens.map(([nome, valor]) => (
        <div key={nome} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)] gap-3 border-t border-linha py-2">
          <dt className="break-words text-suave">{nome}</dt>
          <dd className="font-mono text-[13px] wrap-anywhere">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

function Detalhe({ evento, analisar }: { evento: EventoDaLista; analisar?: (conta: string) => void }) {
  const [aberto, setAberto] = useState<EventoAberto | "falhou" | null>(null);
  useEffect(() => {
    const controle = new AbortController();
    fetch(`/api/eventos/${evento.chave}`, { signal: controle.signal })
      .then((r) => (r.ok ? r.json() : "falhou"))
      .then(setAberto)
      .catch(() => controle.signal.aborted || setAberto("falhou"));
    return () => controle.abort();
  }, [evento.chave]);
  return (
    <div className="space-y-3 border-t border-linha bg-fundo px-4 py-4">
      {aberto === null && <p className="text-suave">Buscando os detalhes…</p>}
      {aberto === "falhou" && <p className="text-alerta">Não foi possível buscar os detalhes.</p>}
      {aberto && aberto !== "falhou" && (
        <>
          <Pares itens={aberto.principais} />
          <details>
            <summary className="cursor-pointer py-1 text-suave">Dados originais do Windows</summary>
            <Pares itens={aberto.originais} />
          </details>
        </>
      )}
      {analisar && evento.conta && (
        <button type="button" onClick={() => analisar(evento.conta!)} className={BOTAO_DISCRETO}>
          Analisar {evento.conta}
        </button>
      )}
    </div>
  );
}

/** Em lista larga, cada parte fica na sua coluna. Em lista estreita, uma embaixo da outra. */
const COLUNAS = "@3xl:grid-cols-[7.5rem_minmax(0,1.3fr)_minmax(0,1.1fr)_minmax(0,1.8fr)_minmax(0,0.8fr)]";
const CELULAS = ["Quando", "Evento", "Conta ou objeto", "Detalhe", "Servidor"];

export function ListaDeEventos({ children }: { children: ReactNode }) {
  return (
    <div className="@container">
      <div aria-hidden="true" className={`hidden gap-x-4 border-b border-linha px-4 py-2 text-[13px] font-medium text-suave @3xl:grid ${COLUNAS}`}>
        {CELULAS.map((c) => (
          <span key={c}>{c}</span>
        ))}
      </div>
      <ul className="divide-y divide-linha">{children}</ul>
    </div>
  );
}

export function LinhaDoEvento({
  evento: e,
  novo,
  nota,
  analisar,
}: {
  evento: EventoDaLista;
  novo?: boolean;
  /** Complemento abaixo do evento. */
  nota?: string;
  analisar?: (conta: string) => void;
}) {
  const [aberto, setAberto] = useState(false);
  return (
    <li className={novo ? "motion-safe:animate-chegou" : ""}>
      <button
        type="button"
        aria-expanded={aberto}
        onClick={() => setAberto(!aberto)}
        className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 px-4 py-2 text-left -outline-offset-2! hover:bg-realce ${COLUNAS}`}
      >
        <span className="col-start-1 row-start-1 flex min-w-0 items-baseline gap-2 @3xl:col-start-2">
          <Ponto tom={e.tom} />
          <span className={`min-w-0 wrap-anywhere ${e.tom === "falha" ? "font-medium text-falha" : ""}`}>{e.titulo}</span>
        </span>
        <span className="col-start-2 row-start-1 text-right whitespace-nowrap tabular-nums @3xl:col-start-1 @3xl:text-left">
          <span className="text-suave">{e.dia}</span> {e.hora}
        </span>
        <span className="col-start-1 row-start-2 min-w-0 pl-4 font-medium wrap-anywhere @3xl:col-start-3 @3xl:row-start-1 @3xl:pl-0">{e.quem}</span>
        <span className="col-span-2 col-start-1 row-start-3 min-w-0 pl-4 wrap-anywhere text-suave @3xl:col-span-1 @3xl:col-start-4 @3xl:row-start-1 @3xl:pl-0">
          {e.detalhe}
          {nota && <span className="block text-[13px]">{nota}</span>}
        </span>
        <span className="col-start-2 row-start-2 min-w-0 text-right wrap-anywhere text-suave @3xl:col-start-5 @3xl:row-start-1 @3xl:text-left">{e.servidor}</span>
      </button>
      {aberto && <Detalhe evento={e} analisar={analisar} />}
    </li>
  );
}
