// Tarefas de fundo. Por enquanto, só a manutenção das partições e da retenção.
import { setTimeout as esperar } from "node:timers/promises";
import { fazerManutencao } from "../src/lib/manutencao";
import { abrirBd } from "./bd";

const INTERVALO_MS = 60 * 60 * 1000;
const parada = new AbortController();
for (const sinal of ["SIGINT", "SIGTERM"] as const) process.once(sinal, () => parada.abort());

const { bd, conexao } = abrirBd();
console.log("Worker iniciado.");
while (!parada.signal.aborted) {
  try {
    const { removidas } = await fazerManutencao(bd);
    if (removidas.length) console.log(`Dias removidos pela retenção: ${removidas.join(", ")}`);
  } catch (erro) {
    console.error("Falha na manutenção:", erro);
  }
  await esperar(INTERVALO_MS, undefined, { signal: parada.signal }).catch(() => {});
}
await conexao.end();
