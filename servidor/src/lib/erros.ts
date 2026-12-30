import type { z } from "zod";

/** Erro que pode ser mostrado a quem está usando a tela. */
export class ErroDeUso extends Error {}

export function validar<T>(esquema: z.ZodType<T>, dados: unknown): T {
  const lido = esquema.safeParse(dados);
  if (!lido.success) throw new ErroDeUso(lido.error.issues[0]?.message ?? "Dados inválidos.");
  return lido.data;
}
