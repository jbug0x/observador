"use client";

import { Elo, Situacao, Tabela } from "@/components/ui";
import type { ServidorAoVivo } from "@/lib/ao-vivo";

const ALTO = 90;

export const PERIODOS = [
  { valor: "24h" as const, texto: "24 horas" },
  { valor: "7d" as const, texto: "7 dias" },
  { valor: "30d" as const, texto: "30 dias" },
];
export const numero = (n: number) => n.toLocaleString("pt-BR");

export function Segmentos<T extends string | number | null>({
  rotulo,
  opcoes,
  atual,
  trocar,
}: {
  rotulo: string;
  opcoes: { valor: T; texto: string }[];
  atual: T;
  trocar: (valor: T) => void;
}) {
  return (
    <div role="group" aria-label={rotulo} className="flex max-w-full divide-x divide-controle overflow-x-auto rounded border border-controle bg-cartao rolagem-escondida">
      {opcoes.map(({ valor, texto }) => (
        <button
          key={String(valor)}
          type="button"
          aria-pressed={valor === atual}
          onClick={() => trocar(valor)}
          className={`min-h-10 px-3 whitespace-nowrap -outline-offset-2! sm:min-h-8.5 ${valor === atual ? "bg-fundo-acao font-medium text-acao" : "hover:bg-realce"}`}
        >
          {texto}
        </button>
      ))}
    </div>
  );
}

/** Linha do uso, sempre na escala de 0 a 100%. */
function Linha({ pontos, alto, className }: { pontos: (number | null)[]; alto: boolean; className: string }) {
  const lidos = pontos.map((p) => p ?? 0);
  if (lidos.length < 2) return <div className={className} />;
  const passo = 100 / (lidos.length - 1);
  const caminho = lidos.map((p, i) => `${i ? "L" : "M"}${(i * passo).toFixed(2)} ${(100 - p).toFixed(1)}`).join("");
  return (
    <svg aria-hidden="true" viewBox="0 -3 100 106" preserveAspectRatio="none" className={`${className} ${alto ? "text-alerta" : "text-acao"}`}>
      <path d={`${caminho}L100 100L0 100Z`} fill="currentColor" opacity="0.12" />
      <path d={caminho} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const gb = (bytes: number) => `${(bytes / 1024 ** 3).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} GB`;

const ultimo = (pontos: (number | null)[]) => pontos.at(-1) ?? null;
const emAlta = (valor: number | null) => valor !== null && valor >= ALTO;

export function Uso({ rotulo, pontos, nota }: { rotulo: string; pontos: (number | null)[]; nota?: string }) {
  const valor = ultimo(pontos);
  const alto = emAlta(valor);
  return (
    <div className="min-w-0">
      <p className="mb-2 flex items-baseline gap-2">
        <span className="font-medium">{rotulo}</span>
        <span className={`font-semibold tabular-nums ${alto ? "text-alerta" : ""}`}>{valor === null ? "Sem dados" : `${Math.round(valor)}%`}</span>
        {nota && <span className="text-suave">{nota}</span>}
      </p>
      <div className="border-y border-linha">
        <Linha pontos={pontos} alto={alto} className="h-24 w-full" />
      </div>
    </div>
  );
}

export const notaDaMemoria = (s: ServidorAoVivo) => (s.memoriaTotal ? `de ${gb(s.memoriaTotal)}` : undefined);

/** Diz de quando são as medidas: a cada segundo ou, com o agente antigo, a cada minuto. */
export function Ritmo({ servidor, conectado }: { servidor: ServidorAoVivo; conectado: boolean }) {
  if (!conectado) return <Situacao tom="alerta">Reconectando…</Situacao>;
  if (!servidor.ultimoSinal) return <Situacao tom="neutro">Sem dados</Situacao>;
  return <span className="text-suave">{servidor.aoVivo ? "Medido a cada segundo" : "Medido a cada minuto"}</span>;
}

function CelulaDeUso({ pontos }: { pontos: (number | null)[] }) {
  const valor = ultimo(pontos);
  const alto = emAlta(valor);
  return (
    <span className="flex items-center gap-3">
      <span className={`w-10 text-right tabular-nums ${alto ? "font-medium text-alerta" : ""}`}>{valor === null ? "–" : `${Math.round(valor)}%`}</span>
      <Linha pontos={pontos} alto={alto} className="h-6 w-28" />
    </span>
  );
}

const SITUACAO = { ok: "Normal", alerta: "Atenção", falha: "Problema na coleta" };

export function TabelaDeServidores({ servidores, conectado, completa }: { servidores: ServidorAoVivo[]; conectado: boolean; completa?: boolean }) {
  return (
    <Tabela colunas={["Servidor", "Situação", "Processador", "Memória", "Último sinal"]}>
      {servidores.map((s) => (
        <tr key={s.id}>
          <td>
            <Elo href={`/servidores/${s.id}`} className="font-medium text-acao">
              {s.nome}
            </Elo>
          </td>
          <td className="min-w-56">
            <Situacao tom={s.tom}>{SITUACAO[s.tom]}</Situacao>
            {(completa ? s.problemas : s.problemas.slice(0, 1)).map((p) => (
              <span key={p} className="block pl-4 text-suave">
                {p}
              </span>
            ))}
            {!completa && s.problemas.length > 1 && <span className="block pl-4 text-suave">e mais {s.problemas.length - 1}</span>}
          </td>
          <td>
            <CelulaDeUso pontos={s.cpu} />
          </td>
          <td>
            <CelulaDeUso pontos={s.memoria} />
          </td>
          <td className="whitespace-nowrap tabular-nums">{conectado ? (s.ultimoSinal ?? "Nunca enviou") : "Reconectando…"}</td>
        </tr>
      ))}
    </Tabela>
  );
}

export function Barras({ intervalos }: { intervalos: { rotulo: string; total: number }[] }) {
  const maior = Math.max(1, ...intervalos.map((i) => i.total));
  return (
    <div>
      <p aria-hidden="true" className="mb-1 text-right text-[13px] text-suave tabular-nums">
        Pico: {numero(maior === 1 && intervalos.every((i) => i.total === 0) ? 0 : maior)}
      </p>
      <ol className="flex h-20 items-end gap-px border-y border-linha">
        {intervalos.map((i, n) => (
          <li key={n} title={`${i.rotulo}: ${numero(i.total)}`} style={{ height: `${(i.total / maior) * 100}%` }} className="flex-1 bg-acao">
            <span className="sr-only">
              {i.rotulo}: {i.total}
            </span>
          </li>
        ))}
      </ol>
      <p aria-hidden="true" className="mt-1 flex justify-between text-[13px] text-suave tabular-nums">
        <span>{intervalos[0]?.rotulo}</span>
        <span>{intervalos.at(-1)?.rotulo}</span>
      </p>
    </div>
  );
}
