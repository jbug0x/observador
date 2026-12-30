"use client";

import { useState } from "react";
import { BOTAO_DISCRETO, CONTROLE, Elo, QUADRO, Situacao } from "@/components/ui";
import { TIPOS } from "@/lib/busca";
import type { EventoDaLista, TipoDeEvento } from "@/lib/eventos";
import { LinhaDoEvento, ListaDeEventos } from "./evento";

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
  analisar,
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
  analisar: (conta: string) => void;
}) {
  const [buscando, setBuscando] = useState(false);
  return (
    <section className={`${QUADRO} flex flex-col`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-3">
        <h2 className="text-[15px] font-semibold">Log ao vivo</h2>
        <Situacao tom={conectado ? "ok" : "alerta"}>{conectado ? "Conectado" : "Reconectando…"}</Situacao>
        <Elo href="/logs">Procurar no histórico</Elo>
        <div className="w-full sm:ml-auto sm:w-60">
          <input
            type="search"
            aria-label="Filtrar por conta, computador ou IP"
            placeholder="Conta, computador ou IP"
            value={q}
            onChange={(e) => mudar({ q: e.target.value })}
            className={CONTROLE}
          />
        </div>
      </div>
      <div role="group" aria-label="Tipo de evento" className="mt-1 flex gap-5 overflow-x-auto border-b border-linha px-4 rolagem-escondida">
        {[null, ...tipos].map((t) => (
          <button
            key={t ?? "tudo"}
            type="button"
            aria-pressed={t === tipo}
            onClick={() => mudar({ tipo: t })}
            className={`-mb-px min-h-10 border-b-2 whitespace-nowrap -outline-offset-2! ${t === tipo ? "border-acao font-medium text-acao" : "border-transparent hover:border-controle"}`}
          >
            {t ? TIPOS[t] : "Tudo"}
          </button>
        ))}
      </div>
      <div className={`max-h-[70vh] min-h-72 overflow-y-auto ${carregando ? "opacity-50" : ""}`}>
        {eventos.length === 0 ? (
          <p className="p-4 text-suave">{carregando ? "Buscando…" : "Nenhum evento ainda. O que chegar aparece na hora."}</p>
        ) : (
          <ListaDeEventos>
            {eventos.map((e) => (
              <LinhaDoEvento key={e.chave} evento={e} novo={novos.has(e.chave)} analisar={analisar} />
            ))}
          </ListaDeEventos>
        )}
        {eventos.length > 0 && !fim && (
          <div className="border-t border-linha p-4">
            <button
              type="button"
              disabled={buscando}
              onClick={async () => {
                setBuscando(true);
                await maisAntigos();
                setBuscando(false);
              }}
              className={BOTAO_DISCRETO}
            >
              {buscando ? "Buscando…" : "Carregar mais antigos"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
