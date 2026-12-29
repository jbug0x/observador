import type { ComponentProps, ReactNode } from "react";

const CONTROLE =
  "w-full rounded-md border border-slate-400 bg-white px-3 py-2 text-base focus:outline-2 focus:outline-offset-1 focus:outline-teal-700";

export function Campo({ rotulo, ajuda, children }: { rotulo: string; ajuda?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{rotulo}</span>
      {children}
      {ajuda && <span className="mt-1 block text-sm text-slate-600">{ajuda}</span>}
    </label>
  );
}

export const Entrada = (props: ComponentProps<"input">) => <input className={CONTROLE} {...props} />;
export const Selecao = (props: ComponentProps<"select">) => <select className={CONTROLE} {...props} />;

export function Titulo({ children, descricao }: { children: ReactNode; descricao?: ReactNode }) {
  return (
    <header className="mb-6">
      <h1 className="text-2xl font-semibold text-balance">{children}</h1>
      {descricao && <p className="mt-1 max-w-prose text-slate-600">{descricao}</p>}
    </header>
  );
}

export function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="mb-10 max-w-xl">
      <h2 className="mb-3 text-lg font-semibold">{titulo}</h2>
      {children}
    </section>
  );
}

export function Tabela({ colunas, children }: { colunas: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-md border border-slate-300 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-300 bg-slate-100">
          <tr>
            {colunas.map((c) => (
              <th key={c} scope="col" className="px-3 py-2 font-medium whitespace-nowrap">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 [&_td]:px-3 [&_td]:py-2 [&_td]:align-top">{children}</tbody>
      </table>
    </div>
  );
}
