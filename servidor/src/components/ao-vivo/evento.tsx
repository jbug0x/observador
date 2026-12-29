"use client";

import { useEffect, useState } from "react";
import { BOTAO_PRINCIPAL } from "@/components/ui";
import type { EventoAberto, EventoDaLista } from "@/lib/eventos";

const COR = { falha: "bg-falha", alerta: "bg-alerta", ok: "bg-ok", neutro: "bg-controle" };

function Pares({ itens }: { itens: [string, string][] }) {
  return (
    <dl className="grid gap-x-8 text-sm 2xl:grid-cols-2">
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
    <div className="space-y-4 px-4 pt-1 pb-5 sm:pl-10">
      {aberto === null && <p className="text-sm text-suave">Buscando os detalhes…</p>}
      {aberto === "falhou" && <p className="text-sm text-alerta">Não foi possível buscar os detalhes.</p>}
      {aberto && aberto !== "falhou" && (
        <>
          <Pares itens={aberto.principais} />
          <details>
            <summary className="cursor-pointer py-1 text-sm text-suave">Dados originais do Windows</summary>
            <Pares itens={aberto.originais} />
          </details>
        </>
      )}
      {analisar && evento.conta && (
        <button type="button" onClick={() => analisar(evento.conta!)} className={`${BOTAO_PRINCIPAL} max-w-full truncate text-sm`}>
          Analisar {evento.conta}
        </button>
      )}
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
        className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-3 px-4 py-2.5 text-left -outline-offset-2! hover:bg-realce"
      >
        <span aria-hidden="true" className={`size-2 rounded-full ${COR[e.tom]}`} />
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2.5">
          <span className="font-medium wrap-anywhere">{e.quem ?? e.titulo}</span>
          {e.quem && <span className={`text-sm ${e.tom === "falha" ? "text-falha" : ""}`}>{e.titulo}</span>}
          <span className="min-w-0 text-sm wrap-anywhere text-suave">{e.detalhe}</span>
          {nota && <span className="basis-full text-xs text-suave">{nota}</span>}
        </span>
        <span className="text-right font-mono text-xs whitespace-nowrap text-suave">
          <span className="block text-[13px] text-texto">{e.hora}</span>
          {e.dia} · {e.servidor}
        </span>
      </button>
      {aberto && <Detalhe evento={e} analisar={analisar} />}
    </li>
  );
}
