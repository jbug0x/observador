// Tarefas de fundo: partições e retenção a cada hora, avisos por e-mail a cada 20 segundos.
import { setTimeout as esperar } from "node:timers/promises";
import { enviarPendentes, procurarAvisos } from "../src/lib/avisos";
import { abrirCorreio } from "../src/lib/email";
import { fazerManutencao } from "../src/lib/manutencao";
import { abrirBd } from "./bd";

const inicio = Date.now();
const parada = new AbortController();
for (const sinal of ["SIGINT", "SIGTERM"] as const) process.once(sinal, () => parada.abort());

const { bd, conexao } = abrirBd();

async function repetir(nome: string, intervaloMs: number, tarefa: () => Promise<void>) {
  while (!parada.signal.aborted) {
    try {
      await tarefa();
    } catch (erro) {
      console.error(`Falha em ${nome}:`, erro);
    }
    await esperar(intervaloMs, undefined, { signal: parada.signal }).catch(() => {});
  }
}

console.log("Worker iniciado.");
await Promise.all([
  repetir("manutenção", 60 * 60_000, async () => {
    const { removidas } = await fazerManutencao(bd);
    if (removidas.length) console.log(`Dias removidos pela retenção: ${removidas.join(", ")}`);
  }),
  repetir("avisos", 20_000, async () => {
    await procurarAvisos(bd, Date.now() - inicio);
    await enviarPendentes(bd, () => abrirCorreio(bd));
  }),
]);
await conexao.end();
