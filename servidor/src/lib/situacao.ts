// Estado de cada servidor observado, para uma tela vazia não parecer tranquilidade.
import { and, asc, desc, eq, gte } from "drizzle-orm";
import type { z } from "zod";
import type { BdOuTransacao } from "@/db/conexao";
import { lacunas, medicoes, servidores } from "@/db/schema";
import { lerConfiguracoes } from "./configuracoes";
import { dataHora } from "./datas";
import type { esquemaSinal } from "./protocolo";

type Tom = "ok" | "alerta" | "falha";
type Sinal = z.infer<typeof esquemaSinal>;
export type CanalMedido = Sinal["canais"][number];
export type SaudeMedida = Sinal["saude"];

const MINUTO_MS = 60 * 1000;
const OCUPACAO_ALTA = 0.9;

export const discoBaixo = (d: { livre_bytes: number; total_bytes: number }, livreMinimo: number) =>
  d.total_bytes > 0 && d.livre_bytes / d.total_bytes < livreMinimo / 100;

export type SituacaoDoServidor = {
  id: number;
  nome: string;
  versao: string | null;
  perfil: string | null;
  ultimoSinalEm: Date | null;
  canais: CanalMedido[];
  saude: SaudeMedida | null;
  /** O que pode esconder eventos: afeta a confiança nas outras telas. */
  falhasDeColeta: string[];
  /** O que merece atenção no próprio servidor. */
  avisos: string[];
};

export async function lerSituacao(bd: BdOuTransacao, desde: Date, agora = Date.now()): Promise<SituacaoDoServidor[]> {
  const { semSinalMinutos, discoLivreMinimo } = await lerConfiguracoes(bd);
  const ativos = await bd.select().from(servidores).where(eq(servidores.ativo, true)).orderBy(asc(servidores.nome));
  return Promise.all(
    ativos.map(async (s) => {
      const [medicao] = await bd
        .select()
        .from(medicoes)
        .where(eq(medicoes.servidorId, s.id))
        .orderBy(desc(medicoes.recebidoEm))
        .limit(1);
      const perdidos = await bd
        .select()
        .from(lacunas)
        .where(and(eq(lacunas.servidorId, s.id), gte(lacunas.fim, desde)))
        .orderBy(desc(lacunas.fim))
        .limit(5);
      const canais = (medicao?.canais ?? []) as CanalMedido[];
      const saude = (medicao?.saude ?? null) as SaudeMedida | null;

      const falhasDeColeta: string[] = [];
      if (!s.ultimoSinalEm) falhasDeColeta.push("O agente nunca enviou dados.");
      else if (agora - s.ultimoSinalEm.getTime() > semSinalMinutos * MINUTO_MS) {
        falhasDeColeta.push(`Sem sinal desde ${dataHora(s.ultimoSinalEm)}.`);
      }
      const avisos: string[] = [];
      for (const c of canais) {
        if (c.erro) falhasDeColeta.push(`O agente não consegue ler o log ${c.canal}: ${c.erro}`);
        const ocupacao = c.maximo_bytes > 0 ? c.tamanho_bytes / c.maximo_bytes : 0;
        if (c.modo === "retain" && ocupacao >= 1) {
          falhasDeColeta.push(`O log ${c.canal} está cheio e o Windows não grava mais nele.`);
        } else if (c.modo === "retain") {
          const cheio = ocupacao >= OCUPACAO_ALTA ? `, já com ${Math.round(ocupacao * 100)}%` : "";
          avisos.push(`O log ${c.canal} vai parar de gravar quando encher${cheio}. Mude para o modo circular.`);
        }
      }
      for (const l of perdidos) {
        falhasDeColeta.push(`Eventos de ${l.canal} perdidos entre ${dataHora(l.inicio)} e ${dataHora(l.fim)}.`);
      }
      for (const d of saude?.discos ?? []) {
        if (discoBaixo(d, discoLivreMinimo)) {
          avisos.push(`Disco ${d.nome} com menos de ${discoLivreMinimo}% livre.`);
        }
      }
      for (const servico of saude?.servicos ?? []) {
        // "desconhecido" é falta de permissão do agente para consultar, não defeito do serviço.
        if (servico.estado !== "em_execucao" && servico.estado !== "desconhecido") avisos.push(`Serviço ${servico.nome}: ${servico.estado}.`);
      }
      return {
        id: s.id,
        nome: s.nome,
        versao: s.versaoAgente,
        perfil: s.perfil,
        ultimoSinalEm: s.ultimoSinalEm,
        canais,
        saude,
        falhasDeColeta,
        avisos,
      };
    }),
  );
}

export const tomDoServidor = (s: SituacaoDoServidor): Tom => (s.falhasDeColeta.length > 0 ? "falha" : s.avisos.length > 0 ? "alerta" : "ok");

/** Uma frase sobre a coleta: um painel vazio precisa dizer se nada houve ou se falta sinal. */
export function resumirColeta(situacao: SituacaoDoServidor[]): { tom: Tom; texto: string } {
  const contar = (tom: Tom) => situacao.filter((s) => tomDoServidor(s) === tom).length;
  const de = `${situacao.length} ${situacao.length === 1 ? "servidor" : "servidores"}`;
  if (situacao.length === 0) return { tom: "alerta", texto: "Nenhum servidor cadastrado ainda" };
  if (contar("falha") > 0) return { tom: "falha", texto: `Problema na coleta em ${contar("falha")} de ${de}` };
  if (contar("alerta") > 0) return { tom: "alerta", texto: `${contar("alerta")} de ${de} merece${contar("alerta") > 1 ? "m" : ""} atenção` };
  return { tom: "ok", texto: `Coleta em dia em ${de}` };
}
