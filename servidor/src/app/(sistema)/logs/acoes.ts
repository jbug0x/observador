"use server";

import { revalidatePath } from "next/cache";
import { obterBd } from "@/db";
import { tentar, type EstadoForm } from "@/lib/acoes";
import { exigir } from "@/lib/auth";
import { apagarFiltro, salvarFiltro } from "@/lib/filtros-salvos";
import { lerId } from "@/lib/ids";

export async function acaoSalvarFiltro(_: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const usuario = await exigir("bloqueios");
  return tentar(async () => {
    await salvarFiltro(obterBd(), usuario.id, String(dados.get("nome") ?? ""), String(dados.get("consulta") ?? ""));
    revalidatePath("/logs");
    return { sucesso: "Filtro salvo. Ele aparece no alto da tela." };
  });
}

export async function acaoApagarFiltro(dados: FormData) {
  const usuario = await exigir("bloqueios");
  const id = lerId(dados.get("id"));
  if (id) await apagarFiltro(obterBd(), usuario.id, id);
  revalidatePath("/logs");
}
