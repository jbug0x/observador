"use client";

import { useEffect, useState } from "react";
import { BOTAO_DISCRETO, Rotulo } from "@/components/ui";
import type { EventoAberto, EventoDaLista, TipoDeEvento } from "@/lib/eventos";

const TIPOS: Record<TipoDeEvento, string> = { falhas: "Falhas de login", bloqueios: "Bloqueios", alteracoes: "Alterações", sistema: "Sistema" };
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

function Detalhe({ evento, filtrar }: { evento: EventoDaLista; filtrar: (texto: string) => void }) {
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
      {evento.quem && (
        <button type="button" onClick={() => filtrar(evento.quem!)} className={`${BOTAO_DISCRETO} max-w-full truncate text-sm`}>
          Ver tudo de {evento.quem}
        </button>
      )}
    </div>
  );
}

function Linha({ evento: e, novo, filtrar }: { evento: EventoDaLista; novo: boolean; filtrar: (texto: string) => void }) {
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
        </span>
        <span className="text-right font-mono text-xs whitespace-nowrap text-suave">
          <span className="block text-[13px] text-texto">{e.hora}</span>
          {e.dia} · {e.servidor}
        </span>
      </button>
      {aberto && <Detalhe evento={e} filtrar={filtrar} />}
    </li>
  );
}

export function Log({
  eventos,
  novos,
  tipos,
  tipo,
  q,
  fim,
  carregando,
  conectado,
  mudar,
  maisAntigos,
}: {
  eventos: EventoDaLista[];
  novos: ReadonlySet<string>;
  tipos: TipoDeEvento[];
  tipo: TipoDeEvento | null;
  q: string;
  fim: boolean;
  carregando: boolean;
  conectado: boolean;
  mudar: (parte: { tipo?: TipoDeEvento | null; q?: string }) => void;
  maisAntigos: () => Promise<void>;
}) {
  const [buscando, setBuscando] = useState(false);
  return (
    <section className="flex min-w-0 flex-col rounded-xl bg-cartao">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-linha p-4">
        <h2 className="flex items-center gap-2.5 text-lg font-medium">
          <span aria-hidden="true" className={`size-2 rounded-full ${conectado ? "bg-ok motion-safe:animate-pulse" : "bg-alerta"}`} />
          Log ao vivo
        </h2>
        {!conectado && <Rotulo className="text-alerta">Reconectando…</Rotulo>}
        <input
          type="search"
          aria-label="Filtrar por conta, computador ou IP"
          placeholder="Conta, computador ou IP"
          value={q}
          onChange={(e) => mudar({ q: e.target.value })}
          className="min-h-10 w-full rounded-lg border border-controle bg-lateral px-3 text-sm placeholder:text-suave sm:ml-auto sm:w-60"
        />
        <div role="group" aria-label="Tipo de evento" className="flex w-full gap-1.5 overflow-x-auto rolagem-escondida">
          {[null, ...tipos].map((t) => (
            <button
              key={t ?? "tudo"}
              type="button"
              aria-pressed={t === tipo}
              onClick={() => mudar({ tipo: t })}
              className={`min-h-9 rounded-full border px-3 text-[13px] whitespace-nowrap ${t === tipo ? "border-ok bg-ok text-sobre-ok" : "border-linha hover:bg-realce"}`}
            >
              {t ? TIPOS[t] : "Tudo"}
            </button>
          ))}
        </div>
      </div>
      <div className={`max-h-[70vh] min-h-72 overflow-y-auto ${carregando ? "opacity-50" : ""}`}>
        {eventos.length === 0 ? (
          <p className="p-5 text-suave">{carregando ? "Buscando…" : "Nada por aqui. O que chegar aparece na hora."}</p>
        ) : (
          <ul className="divide-y divide-linha">
            {eventos.map((e) => (
              <Linha key={e.chave} evento={e} novo={novos.has(e.chave)} filtrar={(texto) => mudar({ q: texto, tipo: null })} />
            ))}
          </ul>
        )}
        {eventos.length > 0 && !fim && (
          <div className="p-4">
            <button
              type="button"
              disabled={buscando}
              onClick={async () => {
                setBuscando(true);
                await maisAntigos();
                setBuscando(false);
              }}
              className={`${BOTAO_DISCRETO} text-sm`}
            >
              {buscando ? "Buscando…" : "Carregar mais antigos"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
