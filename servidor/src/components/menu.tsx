"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const ICONES = {
  painel: "M2 2h5v5H2zM9 2h5v3H9zM9 7h5v7H9zM2 9h5v5H2z",
  logs: "M2.500 3h11M2.500 6.500h4.500M2.500 10h3.500M2.500 13.500h5M10.500 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM12.300 11.300L14 13",
  servidores: "M2 2.500h12V7H2zM2 9h12v4.500H2zM4.500 4.800h1M4.500 11.200h1",
  registros: "M3 3h10M3 6.500h10M3 10h10M3 13.500h6",
  usuarios: "M8 8a2.800 2.800 0 1 0 0-5.600A2.800 2.800 0 0 0 8 8zM2.500 14c.5-3 2.700-4.300 5.500-4.300s5 1.300 5.500 4.300",
  configuracoes: "M2 4.500h6M11.500 4.500H14M2 11.500h2.500M8 11.500h6M9.800 6.300a1.800 1.800 0 1 0 0-3.600 1.800 1.800 0 0 0 0 3.600zM6.200 13.300a1.800 1.800 0 1 0 0-3.600 1.800 1.800 0 0 0 0 3.600z",
  ajuda: "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM6.200 6.400A1.800 1.800 0 1 1 8 8.300v.9M8 11.400v.1",
};
export type ItemDoMenu = { endereco: string; rotulo: string; icone: keyof typeof ICONES };

function Item({ endereco, rotulo, icone, atual }: ItemDoMenu & { atual: boolean }) {
  return (
    <Link
      href={endereco}
      aria-current={atual ? "page" : undefined}
      className={`flex min-h-11 shrink-0 items-center gap-2.5 rounded px-2.5 whitespace-nowrap lg:min-h-9 ${atual ? "bg-fundo-acao font-medium text-acao" : "hover:bg-realce"}`}
    >
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round">
        <path d={ICONES[icone]} />
      </svg>
      {rotulo}
    </Link>
  );
}

export function Menu({ grupos }: { grupos: { titulo?: string; itens: ItemDoMenu[] }[] }) {
  const caminho = usePathname();
  const menu = useRef<HTMLElement>(null);
  // No celular o menu rola de lado, e o item atual pode estar escondido.
  useEffect(() => {
    const faixa = menu.current?.getBoundingClientRect();
    const item = menu.current?.querySelector("[aria-current]")?.getBoundingClientRect();
    if (faixa && item) menu.current!.scrollLeft += item.left - faixa.left - (faixa.width - item.width) / 2;
  }, [caminho]);
  return (
    <nav ref={menu} aria-label="Principal" className="flex gap-1 overflow-x-auto p-0.5 rolagem-escondida lg:flex-col lg:gap-5">
      {grupos.map(({ titulo, itens }) => (
        <div key={titulo ?? ""} className="flex gap-1 lg:flex-col lg:gap-0.5">
          {titulo && <p className="hidden px-2.5 pb-1 text-[13px] text-suave lg:block">{titulo}</p>}
          {itens.map((item) => (
            <Item key={item.endereco} {...item} atual={item.endereco === "/" ? caminho === "/" : caminho.startsWith(item.endereco)} />
          ))}
        </div>
      ))}
    </nav>
  );
}
