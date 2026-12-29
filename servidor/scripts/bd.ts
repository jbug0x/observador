import "dotenv/config";
import { criarBd } from "../src/db/conexao";

export function abrirBd() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  return criarBd(url, 2);
}
