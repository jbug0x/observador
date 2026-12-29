import type { Metadata } from "next";
import { ServidoresAoVivo } from "@/components/ao-vivo/servidores";
import { obterBd } from "@/db";
import { lerAoVivo, lerFiltro } from "@/lib/ao-vivo";
import { exigir } from "@/lib/auth";

export const metadata: Metadata = { title: "Servidores" };

export default async function PaginaServidores() {
  const { papel } = await exigir("servidores");
  return <ServidoresAoVivo inicial={await lerAoVivo(obterBd(), papel, lerFiltro({}), { so: "servidores" })} />;
}
