// Aplica as migrações da pasta ./drizzle no banco de DATABASE_URL.
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { abrirBd } from "./bd";

const { bd, conexao } = abrirBd();
try {
  await migrate(bd, { migrationsFolder: "./drizzle" });
  console.log("Migrações aplicadas.");
} finally {
  await conexao.end();
}
