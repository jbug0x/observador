// Recebimento das mensagens do agente. A resposta só confirma: nunca leva comandos.
import { eq, sql } from "drizzle-orm";
import type { Bd } from "@/db/conexao";
import { eventos, lacunas, medicoes, servidores } from "@/db/schema";
import { lerConfiguracoes } from "./configuracoes";
import { ErroDeCorpo, lerJson } from "./corpo";
import { criarLimite } from "./limite";
import { lerIp, normalizar } from "./normalizar";
import { diaUtc, garantirParticoes } from "./particoes";
import { esquemaEvento, esquemaLote, esquemaPulso, esquemaSinal } from "./protocolo";
import { guardarPulso, usoDaMemoria } from "./pulsos";
import { autenticarAgente } from "./servidores";

const DIA_MS = 24 * 60 * 60 * 1000;
/** Tolerância para relógio adiantado no servidor de origem. */
const FUTURO_MAXIMO_MS = DIA_MS;

const dentroDoLimite = criarLimite(600, 60_000);
// À parte, para o pulso de cada segundo não tirar a vez dos eventos.
const pulsoDentroDoLimite = criarLimite(120, 60_000);

const falha = (status: number, erro: string, cabecalhos?: HeadersInit) =>
  Response.json({ erro }, { status, headers: cabecalhos });

type Tratador = (bd: Bd, servidorId: number, corpo: unknown) => Promise<Response>;

/** Confere token e limite antes de ler o corpo. */
async function atender(bd: Bd, req: Request, tratar: Tratador, limite = dentroDoLimite) {
  const servidor = await autenticarAgente(bd, req.headers.get("authorization"));
  if (!servidor) return falha(401, "Token inválido ou revogado.");
  if (!limite(servidor.id)) return falha(429, "Muitas mensagens.", { "Retry-After": "60" });
  try {
    return await tratar(bd, servidor.id, await lerJson(req));
  } catch (erro) {
    if (erro instanceof ErroDeCorpo) return falha(erro.status, erro.message);
    // O agente tenta de novo em erros 5xx, então nada se perde.
    console.error(`Falha ao receber dados do servidor ${servidor.id}:`, erro);
    return falha(500, "Falha interna.");
  }
}

export const receberEventos = (bd: Bd, req: Request) =>
  atender(bd, req, async (bd, servidorId, corpo) => {
    const lote = esquemaLote.safeParse(corpo);
    if (!lote.success) return falha(400, "Lote inválido.");

    const { retencaoDias } = await lerConfiguracoes(bd);
    const agora = Date.now();
    const maisAntigo = agora - retencaoDias * DIA_MS;
    const rejeitados: { posicao: number; motivo: "formato" | "vencido" | "futuro" }[] = [];

    const novos = lote.data.eventos.flatMap((bruto, posicao) => {
      const lido = esquemaEvento.safeParse(bruto);
      if (!lido.success) {
        rejeitados.push({ posicao, motivo: "formato" });
        return [];
      }
      const { canal, provedor, id, registro, ocorrido_em, dados } = lido.data;
      const quando = ocorrido_em.getTime();
      if (quando < maisAntigo || quando > agora + FUTURO_MAXIMO_MS) {
        rejeitados.push({ posicao, motivo: quando < maisAntigo ? "vencido" : "futuro" });
        return [];
      }
      return [
        {
          servidorId,
          canal,
          provedor,
          registro,
          eventoId: id,
          ocorridoEm: ocorrido_em,
          dados,
          ...normalizar(canal, id, dados),
        },
      ];
    });

    let gravados = 0;
    if (novos.length) {
      await garantirParticoes(bd, novos.map((e) => diaUtc(e.ocorridoEm)));
      const linhas = await bd
        .insert(eventos)
        .values(novos)
        .onConflictDoNothing()
        .returning({ registro: eventos.registro });
      gravados = linhas.length;
    }
    return Response.json({ gravados, repetidos: novos.length - gravados, rejeitados });
  });

export const receberSinal = (bd: Bd, req: Request) =>
  atender(bd, req, async (bd, servidorId, corpo) => {
    const lido = esquemaSinal.safeParse(corpo);
    if (!lido.success) return falha(400, "Sinal inválido.");
    const { versao, perfil, canais, saude, lacunas: informadas } = lido.data;
    const agora = new Date();
    // O último é o que o Caddy viu; os anteriores podem ter sido inventados por quem enviou.
    const endereco = lerIp(req.headers.get("x-forwarded-for")?.split(",").at(-1));

    await bd.transaction(async (tx) => {
      await tx
        .update(servidores)
        .set({ versaoAgente: versao, perfil, ultimoSinalEm: agora, ...(endereco && { endereco }) })
        .where(eq(servidores.id, servidorId));
      await tx.insert(medicoes).values({ servidorId, recebidoEm: agora, saude, canais }).onConflictDoNothing();
      for (const { canal, inicio, fim } of informadas) {
        await tx
          .insert(lacunas)
          .values({ servidorId, canal, inicio, fim })
          .onConflictDoUpdate({
            target: [lacunas.servidorId, lacunas.canal, lacunas.inicio],
            set: { fim: sql`greatest(${lacunas.fim}, excluded.fim)` },
          });
      }
    });
    return Response.json({ recebido: true });
  });

/** Processador e memória a cada segundo, só para a tela ao vivo. */
export const receberPulso = (bd: Bd, req: Request) =>
  atender(
    bd,
    req,
    async (_, servidorId, corpo) => {
      const lido = esquemaPulso.safeParse(corpo);
      if (!lido.success) return falha(400, "Pulso inválido.");
      const { cpu_percentual, memoria_total_bytes, memoria_livre_bytes } = lido.data;
      guardarPulso(servidorId, {
        em: Date.now(),
        cpu: cpu_percentual,
        memoria: usoDaMemoria(memoria_total_bytes, memoria_livre_bytes),
      });
      return Response.json({ recebido: true });
    },
    pulsoDentroDoLimite,
  );
