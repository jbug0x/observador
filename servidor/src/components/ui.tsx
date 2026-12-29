import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

const CONTROLE = "min-h-11 w-full rounded-lg border border-controle bg-lateral px-3 py-2 text-base placeholder:text-suave";
const BOTAO = "min-h-11 rounded-lg px-4 py-2 font-medium disabled:opacity-60";
export const BOTAO_PRINCIPAL = `${BOTAO} bg-texto text-lateral hover:bg-white`;
export const BOTAO_DISCRETO = `${BOTAO} border border-controle hover:bg-realce`;

export type Tom = "ok" | "alerta" | "falha" | "neutro";
const FUNDO: Record<Tom, string> = { ok: "bg-ok", alerta: "bg-alerta", falha: "bg-falha", neutro: "bg-controle" };

export function Ponto({ tom }: { tom: Tom }) {
  return <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${FUNDO[tom]}`} />;
}

export function Rotulo({ children, className = "text-suave" }: { children: ReactNode; className?: string }) {
  return <span className={`font-mono text-xs tracking-wider uppercase ${className}`}>{children}</span>;
}

export function Elo({ className = "text-ok", ...props }: ComponentProps<typeof Link>) {
  return <Link className={`underline underline-offset-4 hover:decoration-2 ${className}`} {...props} />;
}

export function Campo({ rotulo, ajuda, children }: { rotulo: string; ajuda?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{rotulo}</span>
      {children}
      {ajuda && <span className="mt-1.5 block text-sm text-suave">{ajuda}</span>}
    </label>
  );
}

export const Entrada = (props: ComponentProps<"input">) => <input className={CONTROLE} {...props} />;
export const Selecao = (props: ComponentProps<"select">) => <select className={CONTROLE} {...props} />;

export function Titulo({
  children,
  descricao,
  estado,
  acao,
}: {
  children: ReactNode;
  descricao?: ReactNode;
  estado?: { tom: Tom; texto: string };
  acao?: ReactNode;
}) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-5">
      <div className="min-w-0">
        {estado && (
          <p className="mb-2 flex items-center gap-2 text-sm">
            <Ponto tom={estado.tom} />
            {estado.texto}
          </p>
        )}
        <h1 className="text-3xl leading-tight font-normal tracking-tight text-balance break-words sm:text-4xl">{children}</h1>
        {descricao && <p className="mt-2 max-w-prose text-suave">{descricao}</p>}
      </div>
      {acao}
    </header>
  );
}

export function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="rounded-xl bg-cartao p-5">
      <h2 className="mb-4 text-lg font-medium">{titulo}</h2>
      {children}
    </section>
  );
}

export function Tabela({ colunas, children }: { colunas: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl bg-cartao">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-linha">
          <tr>
            {colunas.map((c) => (
              <th key={c} scope="col" className="px-4 py-3 font-mono text-xs font-normal tracking-wider whitespace-nowrap text-suave uppercase">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-linha [&_td]:px-4 [&_td]:py-3 [&_td]:align-top [&_td:first-child]:whitespace-nowrap">{children}</tbody>
      </table>
    </div>
  );
}

/** Célula com dado técnico: horário, computador, endereço. */
export function Dado({ children, vazio = "Não informado" }: { children?: ReactNode; vazio?: string }) {
  return <td className={`font-mono text-[13px] ${children ? "" : "text-suave"}`}>{children || vazio}</td>;
}
