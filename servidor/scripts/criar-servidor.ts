// Cadastra um servidor e mostra o token do agente. Uso: pnpm servidor:criar "<nome>"
import { criarServidor } from "../src/lib/servidores";
import { abrirBd } from "./bd";

const nome = process.argv[2];
if (!nome) {
  console.error('Uso: pnpm servidor:criar "<nome>"');
  process.exit(1);
}

const { bd, conexao } = abrirBd();
try {
  const { token } = await criarServidor(bd, nome);
  console.log(`Servidor "${nome}" cadastrado. Guarde o token, ele não será mostrado de novo:\n${token}`);
} finally {
  await conexao.end();
}
