import { lt } from "drizzle-orm";
import type { Bd } from "@/db/conexao";
import { medicoes, sessoes } from "@/db/schema";
import { limparAvisos } from "./avisos";
import { lerConfiguracoes } from "./configuracoes";
import { diaUtc, garantirParticoes, removerParticoesVencidas } from "./particoes";

const DIA_MS = 24 * 60 * 60 * 1000;

/** Cria as partições dos próximos dias e apaga o que passou da retenção. */
export async function fazerManutencao(bd: Bd, agora = new Date()) {
  const { retencaoDias } = await lerConfiguracoes(bd);
  await garantirParticoes(bd, [0, 1, 2].map((d) => diaUtc(new Date(agora.getTime() + d * DIA_MS))));
  const removidas = await removerParticoesVencidas(bd, retencaoDias, agora);
  const vencidosAntesDe = new Date(agora.getTime() - retencaoDias * DIA_MS);
  await bd.delete(medicoes).where(lt(medicoes.recebidoEm, vencidosAntesDe));
  await limparAvisos(bd, vencidosAntesDe, agora);
  await bd.delete(sessoes).where(lt(sessoes.expiraEm, agora));
  return { removidas };
}
