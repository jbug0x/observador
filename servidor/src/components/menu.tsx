"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ICONES = {
  painel: "M2 2h5v5H2zM9 2h5v3H9zM9 7h5v7H9zM2 9h5v5H2z",
  logs: "M2.500 3h11M2.500 6.500h4.500M2.500 10h3.500M2.500 13.500h5M10.500 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM12.300 11.300L14 13",
  servidores: "M2 2.5h12V7H2zM2 9h12v4.500H2zM4.500 4.800h1M4.500 11.200h1",
  registros: "M3 3h10M3 6.500h10M3 10h10M3 13.500h6",
  usuarios: "M8 8a2.800 2.800 0 1 0 0-5.600A2.800 2.800 0 0 0 8 8zM2.500 14c.5-3 2.700-4.300 5.500-4.300s5 1.300 5.500 4.300",
};
export type ItemDoMenu = { endereco: string; rotulo: string; icone: keyof typeof ICONES };

export function Menu({ itens }: { itens: ItemDoMenu[] }) {
  const caminho = usePathname();
  return (
    <nav aria-label="Principal" className="flex gap-1 overflow-x-auto p-0.5 pb-2 [scrollbar-width:thin] lg:flex-col">
      {itens.map(({ endereco, rotulo, icone }) => {
        const atual = endereco === "/" ? caminho === "/" : caminho.startsWith(endereco);
        return (
          <Link
            key={endereco}
            href={endereco}
            aria-current={atual ? "page" : undefined}
            className={`flex min-h-11 shrink-0 items-center gap-3 rounded-lg px-3 whitespace-nowrap hover:bg-realce ${atual ? "bg-realce" : "text-texto/80"}`}
          >
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round">
              <path d={ICONES[icone]} />
            </svg>
            {rotulo}
          </Link>
        );
      })}
    </nav>
  );
}
