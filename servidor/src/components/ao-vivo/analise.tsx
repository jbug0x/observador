"use client";

import { useEffect, useState } from "react";
import { JanelaAberta } from "@/components/janela";
import { BOTAO_DISCRETO, Rotulo } from "@/components/ui";
import type { Analise } from "@/lib/analise";
import type { PeriodoDaTela } from "@/lib/ao-vivo";
import { duracao } from "@/lib/leitura";
import { LinhaDoEvento } from "./evento";
import { Barras, PERIODOS, Segmentos, numero } from "./pecas";

function Conteudo({ a, trocarConta }: { a: Analise; trocarConta: (conta: string) => void }) {
  if (a.eventos.length === 0) return <p className="text-suave">Nada desta conta neste período. Escolha um período maior.</p>;
  return (
    <div className="space-y-7">
      {a.leitura && (
        <section className="rounded-xl bg-fundo-alerta p-5">
          <Rotulo className="text-alerta">O que parece ser</Rotulo>
          <h3 className="mt-1.5 text-xl leading-snug font-medium">{a.leitura.titulo}</h3>
          <ul className="mt-3 list-disc space-y-1.5 pl-5">
            {a.leitura.sinais.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          <h4 className="mt-4 font-medium">O que conferir</h4>
          <ol className="mt-1.5 list-decimal space-y-1.5 pl-5">
            {a.leitura.conferir.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ol>
        </section>
      )}

      {a.total > 0 && (
        <section className="grid gap-x-8 gap-y-5 md:grid-cols-[auto_minmax(0,1fr)]">
          <div>
            <p className="text-5xl leading-none font-light tracking-tighter tabular-nums">{numero(a.total)}</p>
            <p className="mt-1.5 text-sm text-suave">{a.total === 1 ? "tentativa" : "tentativas"}</p>
            <dl className="mt-3 space-y-1 text-sm">
              <div>
                <dt className="inline text-suave">Primeira: </dt>
                <dd className="inline font-mono text-[13px]">{a.primeira}</dd>
              </div>
              <div>
                <dt className="inline text-suave">Última: </dt>
                <dd className="inline font-mono text-[13px]">{a.ultima}</dd>
              </div>
              {a.ultimoLogin && (
                <div>
                  <dt className="inline text-suave">Último login certo: </dt>
                  <dd className="inline font-mono text-[13px] text-ok">{a.ultimoLogin.quando}</dd>
                </div>
              )}
            </dl>
          </div>
          <Barras intervalos={a.intervalos} />
        </section>
      )}

      {a.grupos.length > 0 && (
        <section>
          <h3 className="mb-2 text-lg font-medium">Erros encontrados</h3>
          <ul className="divide-y divide-linha border-y border-linha">
            {a.grupos.map((g) => (
              <li key={[g.motivo, g.codigo, g.via, g.origem, g.servidor].join("|")} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-3">
                <div>
                  <p className="font-medium">
                    {g.motivo} {g.codigo && <span className="ml-1 font-mono text-xs font-normal text-suave">{g.codigo}</span>}
                  </p>
                  <p className="text-sm wrap-anywhere text-suave">
                    De {g.origem ?? "origem não informada"}, por {g.via}, no servidor {g.servidor}
                  </p>
                  <p className="text-sm text-suave">{g.total === 1 ? `Em ${g.ultima}` : `De ${g.primeira} até ${g.ultima}`}</p>
                </div>
                <p className="font-mono text-[13px]">{numero(g.total)}×</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {a.outras.contas.length > 0 && (
        <section>
          <h3 className="mb-2 text-lg font-medium">Outras contas com falha a partir de {a.outras.origem}</h3>
          <ul className="flex flex-wrap gap-2">
            {a.outras.contas.slice(0, 20).map((c) => (
              <li key={c.conta}>
                <button type="button" onClick={() => trocarConta(c.conta)} className="min-h-9 rounded-full border border-controle px-3 text-sm hover:bg-realce">
                  {c.conta} <span className="font-mono text-xs text-suave">{numero(c.total)}×</span>
                </button>
              </li>
            ))}
            {a.outras.contas.length > 20 && <li className="self-center text-sm text-suave">e mais {numero(a.outras.contas.length - 20)}</li>}
          </ul>
        </section>
      )}

      <section>
        <h3 className="text-lg font-medium">Linha do tempo</h3>
        <p className="mb-2 text-sm text-suave">
          {a.cortada ? `Os ${a.eventos.length} eventos mais recentes. ` : ""}Clique em um para ver os dados originais do Windows.
        </p>
        <ul className="divide-y divide-linha rounded-xl border border-linha">
          {a.eventos.map((e, i) => {
            const anterior = a.eventos[i + 1];
            const nota = anterior && (e.em - anterior.em < 1000 ? "no mesmo instante da anterior" : `${duracao(e.em - anterior.em)} depois da anterior`);
            return <LinhaDoEvento key={e.chave} evento={e} nota={nota} />;
          })}
        </ul>
      </section>
    </div>
  );
}

/** Reúne o que se sabe sobre as falhas de uma conta e diz o que elas parecem ser. */
export function JanelaDeAnalise({
  conta,
  periodoInicial,
  abrir,
  filtrar,
}: {
  conta: string;
  periodoInicial: PeriodoDaTela;
  /** Outra conta, ou null para fechar. */
  abrir: (conta: string | null) => void;
  filtrar: (conta: string) => void;
}) {
  const [periodo, setPeriodo] = useState(periodoInicial);
  const consulta = new URLSearchParams({ conta, periodo }).toString();
  const [lida, setLida] = useState<{ consulta: string; analise: Analise | null } | null>(null);
  useEffect(() => {
    const controle = new AbortController();
    fetch(`/api/analise?${consulta}`, { cache: "no-store", signal: controle.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((analise) => setLida({ consulta, analise }))
      .catch(() => controle.signal.aborted || setLida({ consulta, analise: null }));
    return () => controle.abort();
  }, [consulta]);
  const pronta = lida?.consulta === consulta;
  return (
    <JanelaAberta titulo={`Análise de ${conta}`} larga fechar={() => abrir(null)}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Segmentos rotulo="Período da análise" opcoes={PERIODOS} atual={periodo} trocar={setPeriodo} />
        <button
          type="button"
          className={`${BOTAO_DISCRETO} text-sm`}
          onClick={() => {
            filtrar(conta);
            abrir(null);
          }}
        >
          Filtrar o log por esta conta
        </button>
      </div>
      {!pronta && <p className="py-10 text-suave">Analisando…</p>}
      {pronta && !lida.analise && <p className="py-10 text-alerta">Não foi possível analisar agora. Feche e tente de novo.</p>}
      {pronta && lida.analise && <Conteudo a={lida.analise} trocarConta={abrir} />}
    </JanelaAberta>
  );
}
