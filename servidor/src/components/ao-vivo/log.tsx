"use client";

import { useState } from "react";
import { BOTAO_DISCRETO, Rotulo } from "@/components/ui";
import type { EventoDaLista, TipoDeEvento } from "@/lib/eventos";
import { LinhaDoEvento } from "./evento";

const TIPOS: Record<TipoDeEvento, string> = { falhas: "Falhas de login", bloqueios: "Bloqueios", alteracoes: "Alterações", sistema: "Sistema" };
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
              <LinhaDoEvento key={e.chave} evento={e} novo={novos.has(e.chave)} analisar={analisar} />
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
