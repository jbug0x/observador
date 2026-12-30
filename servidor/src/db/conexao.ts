// Sem "server-only": também é usado pelos scripts e testes.
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export function criarBd(url: string, max = 10) {
  // Com uma partição por dia, compilar a consulta (JIT) leva segundos; executá-la, milissegundos.
  const conexao = postgres(url, { max, onnotice: () => {}, connection: { jit: "off" } });
  return { bd: drizzle({ client: conexao, schema }), conexao };
}

export type Bd = ReturnType<typeof criarBd>["bd"];
/** Banco ou transação aberta. */
export type BdOuTransacao = Bd | Parameters<Parameters<Bd["transaction"]>[0]>[0];
