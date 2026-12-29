import type { Metadata } from "next";
import { PainelAoVivo } from "@/components/ao-vivo/painel";
import { obterBd } from "@/db";
import { lerAoVivo, lerFiltro } from "@/lib/ao-vivo";
import { exigir } from "@/lib/auth";
import { tiposDoPapel } from "@/lib/eventos";

export const metadata: Metadata = { title: "Painel" };

export default async function Painel({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { papel } = await exigir("painel");
  const filtro = lerFiltro(await searchParams);
  const inicial = await lerAoVivo(obterBd(), papel, filtro);
  return <PainelAoVivo inicial={inicial} filtroInicial={filtro} tipos={tiposDoPapel(papel)} />;
}
