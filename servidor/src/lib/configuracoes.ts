import type { Bd } from "@/db/conexao";
import { configuracoes } from "@/db/schema";

export async function lerConfiguracoes(bd: Bd) {
  const [linha] = await bd.select().from(configuracoes);
  if (!linha) throw new Error("Tabela configuracoes vazia: rode as migrações.");
  return linha;
}
