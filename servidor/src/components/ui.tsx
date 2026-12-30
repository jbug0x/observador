import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export const CONTROLE =
  "min-h-11 w-full rounded border border-controle bg-cartao px-2.5 py-1.5 text-base placeholder:text-suave sm:min-h-9 sm:text-sm";
const BOTAO = "inline-flex min-h-11 items-center justify-center rounded px-3.5 py-1.5 text-sm font-medium disabled:opacity-60 sm:min-h-9";
export const BOTAO_PRINCIPAL = `${BOTAO} bg-acao text-sobre-acao hover:opacity-90`;
export const BOTAO_DISCRETO = `${BOTAO} border border-controle bg-cartao hover:bg-realce`;
/** Área branca com borda, onde ficam listas, tabelas e formulários. */
export const QUADRO = "min-w-0 rounded-md border border-linha bg-cartao";

export type Tom = "ok" | "alerta" | "falha" | "neutro";
const FUNDO: Record<Tom, string> = { ok: "bg-ok", alerta: "bg-alerta", falha: "bg-falha", neutro: "bg-controle" };

export function Ponto({ tom }: { tom: Tom }) {
  return <span aria-hidden="true" className={`inline-block size-2 shrink-0 rounded-full ${FUNDO[tom]}`} />;
}

/** Situação com palavra, e não só com cor. */
export function Situacao({ tom, children }: { tom: Tom; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Ponto tom={tom} />
      {children}
    </span>
  );
}

export function Elo({ className = "text-acao", ...props }: ComponentProps<typeof Link>) {
  return <Link className={`underline underline-offset-3 hover:decoration-2 ${className}`} {...props} />;
}

export function Campo({ rotulo, ajuda, children }: { rotulo: string; ajuda?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{rotulo}</span>
      {children}
      {ajuda && <span className="mt-1 block text-[13px] text-suave">{ajuda}</span>}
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
  ajuda,
  voltar,
}: {
  children: ReactNode;
  descricao?: ReactNode;
  estado?: { tom: Tom; texto: string };
  acao?: ReactNode;
  /** Assunto da tela de ajuda. */
  ajuda?: string;
  voltar?: { endereco: string; rotulo: string };
}) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        {voltar && (
          <p className="mb-1.5">
            <Elo href={voltar.endereco}>{voltar.rotulo}</Elo>
          </p>
        )}
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h1 className="text-[1.375rem] leading-tight font-semibold wrap-anywhere">{children}</h1>
          {estado && <Situacao tom={estado.tom}>{estado.texto}</Situacao>}
          {ajuda && <Elo href={`/ajuda#${ajuda}`}>Ajuda</Elo>}
        </div>
        {descricao && <p className="mt-1 max-w-prose text-suave">{descricao}</p>}
      </div>
      {acao}
    </header>
  );
}

export function Secao({ titulo, descricao, lado, children }: { titulo: string; descricao?: string; lado?: ReactNode; children: ReactNode }) {
  return (
    <section className={QUADRO}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-linha px-4 py-3">
        <h2 className="text-[15px] font-semibold">{titulo}</h2>
        {lado}
        {descricao && <p className="basis-full text-suave">{descricao}</p>}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Tabela({ colunas, children }: { colunas: string[]; children: ReactNode }) {
  return (
    <div className={`${QUADRO} overflow-x-auto`}>
      <table className="w-full text-left">
        <thead className="border-b border-linha">
          <tr>
            {colunas.map((c) => (
              <th key={c} scope="col" className="px-4 py-2.5 text-[13px] font-medium whitespace-nowrap text-suave">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-linha [&_td]:px-4 [&_td]:py-2.5 [&_td:first-child]:whitespace-nowrap">{children}</tbody>
      </table>
    </div>
  );
}

/** Célula com horário, endereço ou outro dado que pode faltar. */
export function Dado({ children, vazio = "Não informado" }: { children?: ReactNode; vazio?: string }) {
  return <td className={`tabular-nums ${children ? "" : "text-suave"}`}>{children || vazio}</td>;
}
