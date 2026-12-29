"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Ponto, Rotulo } from "@/components/ui";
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
    <div role="group" aria-label={rotulo} className="flex max-w-full gap-1 overflow-x-auto rolagem-escondida rounded-xl bg-cartao p-1">
      {opcoes.map(({ valor, texto }) => (
        <button
          key={String(valor)}
          type="button"
          aria-pressed={valor === atual}
          onClick={() => trocar(valor)}
          className={`min-h-10 rounded-lg px-3.5 text-sm whitespace-nowrap ${valor === atual ? "bg-texto text-lateral" : "hover:bg-realce"}`}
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
    <svg aria-hidden="true" viewBox="0 -3 100 106" preserveAspectRatio="none" className={`${className} ${alto ? "text-alerta" : "text-ok"}`}>
      <path d={`${caminho}L100 100L0 100Z`} fill="currentColor" opacity="0.12" />
      <path d={caminho} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const gb = (bytes: number) => `${(bytes / 1024 ** 3).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} GB`;

export function Uso({ rotulo, pontos, nota, grande }: { rotulo: string; pontos: (number | null)[]; nota?: string; grande?: boolean }) {
  const valor = pontos.at(-1) ?? null;
  const alto = valor !== null && valor >= ALTO;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Rotulo>{rotulo}</Rotulo>
      <p className="flex items-baseline gap-1.5">
        <span className={`leading-none font-light tracking-tighter tabular-nums ${grande ? "text-6xl" : "text-4xl"} ${alto ? "text-alerta" : ""}`}>
          {valor === null ? "–" : Math.round(valor)}
        </span>
        <span className="font-mono text-[13px]">%</span>
        {nota && <span className="ml-auto truncate text-xs text-suave">{nota}</span>}
      </p>
      <Linha pontos={pontos} alto={alto} className={`w-full ${grande ? "h-24" : "h-10"}`} />
    </div>
  );
}

export const notaDaMemoria = (s: ServidorAoVivo) => (s.memoriaTotal ? `de ${gb(s.memoriaTotal)}` : undefined);

/** Diz de quando são as medidas: a cada segundo ou, com o agente antigo, a cada minuto. */
export function Ritmo({ servidor, conectado }: { servidor: ServidorAoVivo; conectado: boolean }) {
  if (!conectado) return <Rotulo className="text-alerta">Reconectando…</Rotulo>;
  if (!servidor.ultimoSinal) return <Rotulo>Sem dados</Rotulo>;
  return servidor.aoVivo ? <Rotulo className="text-ok">Ao vivo</Rotulo> : <Rotulo>Por minuto</Rotulo>;
}

export function CartaoDoServidor({ servidor: s, conectado, completo }: { servidor: ServidorAoVivo; conectado: boolean; completo?: boolean }) {
  const problemas = completo ? s.problemas : s.problemas.slice(0, 1);
  return (
    <Link href={`/servidores/${s.id}`} className="group flex min-w-0 flex-col gap-5 rounded-xl bg-cartao p-5 hover:bg-realce">
      <span className="flex items-center gap-2.5">
        <Ponto tom={s.tom} />
        <span className="min-w-0 flex-1 truncate text-lg font-medium underline-offset-4 group-hover:underline">{s.nome}</span>
        <Ritmo servidor={s} conectado={conectado} />
      </span>
      <div className="grid grid-cols-2 gap-6">
        <Uso rotulo="Processador" pontos={s.cpu} />
        <Uso rotulo="Memória" pontos={s.memoria} nota={notaDaMemoria(s)} />
      </div>
      {problemas.length > 0 && (
        <ul className={`space-y-1 text-sm ${s.tom === "falha" ? "text-falha" : "text-alerta"}`}>
          {problemas.map((p) => (
            <li key={p}>{p}</li>
          ))}
          {!completo && s.problemas.length > 1 && <li className="text-suave">e mais {s.problemas.length - 1}</li>}
        </ul>
      )}
    </Link>
  );
}

export function Bloco({ titulo, lado, className = "", children }: { titulo: string; lado?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`min-w-0 rounded-xl bg-cartao p-5 ${className}`}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-medium">{titulo}</h2>
        {lado}
      </div>
      {children}
    </section>
  );
}

export function Barras({ intervalos }: { intervalos: { rotulo: string; total: number }[] }) {
  const maior = Math.max(1, ...intervalos.map((i) => i.total));
  return (
    <div>
      <ol className="flex h-16 items-end gap-0.5">
        {intervalos.map((i, n) => (
          <li
            key={n}
            title={`${i.rotulo}: ${numero(i.total)}`}
            style={{ height: `${Math.max(3, (i.total / maior) * 100)}%` }}
            className={`flex-1 rounded-xs ${i.total >= maior * 0.7 ? "bg-alerta" : "bg-apagado"}`}
          >
            <span className="sr-only">
              {i.rotulo}: {i.total}
            </span>
          </li>
        ))}
      </ol>
      <p aria-hidden="true" className="mt-1.5 flex justify-between font-mono text-xs text-suave">
        <span>{intervalos[0]?.rotulo}</span>
        <span>{intervalos.at(-1)?.rotulo}</span>
      </p>
    </div>
  );
}
