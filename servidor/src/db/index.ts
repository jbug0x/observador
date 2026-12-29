import "server-only";
import { criarBd, type Bd } from "./conexao";

// A conexão só é criada no primeiro uso: durante o `next build` não há banco.
const guardado = globalThis as unknown as { bd?: Bd };

export function obterBd(): Bd {
  if (guardado.bd) return guardado.bd;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida. Veja o arquivo .env.example.");
  return (guardado.bd = criarBd(url).bd);
}
