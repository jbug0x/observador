// Decide o que vira aviso, junta tudo o que surgiu na mesma verificação em um e-mail e cuida da fila.
import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, lte, or } from "drizzle-orm";
import { z } from "zod";
import type { Bd, BdOuTransacao } from "@/db/conexao";
import { avisados, avisos, configuracoes, eventos, servidores } from "@/db/schema";
import { identidade, JANELA_MS, listarBloqueios } from "./bloqueios";
import { lerConfiguracoes } from "./configuracoes";
import { dataHora } from "./datas";
import { lerContaEmail, type Enviar } from "./email";
import { ErroDeUso, validar } from "./erros";
import { descrever } from "./explicacoes";
import { registrar, type Autor } from "./registros";
import { lerSituacao } from "./situacao";

const MINUTO_MS = 60_000;
const HORA_MS = 60 * MINUTO_MS;
/** Eventos que chegam com mais atraso que isso não avisam mais. Também é até quando se tenta enviar. */
const VALIDADE_MS = 24 * HORA_MS;
/** Uma conta que bloqueia sem parar avisa uma vez por hora. */
const REPETIR_CONTA_MS = HORA_MS;
/** Dá tempo de o outro servidor mandar o mesmo bloqueio, às vezes com o computador que faltava. */
const JUNTAR_MS = 15_000;
const LOGS_APAGADOS_E_QUEDAS = [1102, 104, 41, 6008];
const MAXIMO_POR_EMAIL = 30;
export const MAXIMO_DESTINATARIOS = 10;

type Item = { titulo: string; linhas: string[] };

export const TIPOS_DE_AVISO = {
  avisarBloqueios: { rotulo: "Conta bloqueada", ajuda: "No máximo um aviso por hora para a mesma conta." },
  avisarServidores: { rotulo: "Servidor sem sinal ou com problema na coleta", ajuda: "Avisa também quando volta ao normal." },
  avisarGraves: { rotulo: "Log apagado ou desligamento inesperado", ajuda: "Um log apagado pode ser alguém escondendo o que fez." },
} as const;
type TipoDeAviso = keyof typeof TIPOS_DE_AVISO;
const TIPOS = Object.keys(TIPOS_DE_AVISO) as TipoDeAviso[];

const esquema = z.object({
  avisosPara: z
    .string()
    .transform((texto) => [...new Set(texto.toLowerCase().split(/[\s,;]+/).filter(Boolean))])
    .pipe(z.array(z.email("Confira os endereços de e-mail: algum está incompleto.")).max(MAXIMO_DESTINATARIOS, `Use até ${MAXIMO_DESTINATARIOS} endereços.`)),
  avisarBloqueios: z.boolean(),
  avisarServidores: z.boolean(),
  avisarGraves: z.boolean(),
});

export async function alterarAvisos(bd: Bd, autor: Autor, dados: unknown) {
  const novo = validar(esquema, dados);
  return bd.transaction(async (tx) => {
    const [atual] = await tx.select().from(configuracoes).for("update");
    const mudancas: Record<string, string> = {};
    const lista = (enderecos: string[]) => enderecos.join(" ") || "ninguém";
    if (lista(novo.avisosPara) !== lista(atual.avisosPara)) mudancas["avisos para"] = lista(novo.avisosPara);
    for (const tipo of TIPOS) {
      if (novo[tipo] !== atual[tipo]) mudancas[`aviso de ${TIPOS_DE_AVISO[tipo].rotulo.toLowerCase()}`] = novo[tipo] ? "ligado" : "desligado";
    }
    if (Object.keys(mudancas).length === 0) return false;
    // Ao ligar, só conta o que acontecer dali em diante.
    const ligou = (atual.avisosPara.length === 0 && novo.avisosPara.length > 0) || TIPOS.some((t) => novo[t] && !atual[t]);
    await tx.update(configuracoes).set({ ...novo, ...(ligou && { avisosDesde: new Date() }) });
    await registrar(tx, autor, "configuracoes_alteradas", mudancas);
    return true;
  });
}

export async function pedirTeste(bd: Bd, quem: string) {
  if (!(await lerContaEmail(bd))) throw new ErroDeUso("Configure a conta de e-mail antes de testar.");
  const { avisosPara } = await lerConfiguracoes(bd);
  if (avisosPara.length === 0) throw new ErroDeUso("Salve ao menos um endereço antes de testar.");
  const [pendente] = await bd.select({ id: avisos.id }).from(avisos).where(and(isNull(avisos.enviadoEm), gt(avisos.criadoEm, new Date(Date.now() - MINUTO_MS))));
  if (pendente) throw new ErroDeUso("Já há um e-mail na fila. Aguarde um minuto.");
  await bd.insert(avisos).values({
    assunto: "[Observador] Teste de aviso",
    texto: `Se você recebeu este e-mail, os avisos do Observador estão funcionando.\n\nTeste pedido por ${quem}.\n`,
  });
}

/** Marca como avisado e devolve se ainda não era. */
async function primeiraVez(tx: BdOuTransacao, tipo: "bloqueio" | "grave", referencia: string, quando: Date) {
  const linhas = await tx.insert(avisados).values({ tipo, referencia, quando }).onConflictDoNothing().returning();
  return linhas.length > 0;
}

async function novosBloqueios(tx: BdOuTransacao, desde: Date, agora: Date) {
  const { bloqueios } = await listarBloqueios(tx, { desde });
  const itens: Item[] = [];
  for (const b of bloqueios.reverse()) {
    if (b.inicio.getTime() > agora.getTime() - JUNTAR_MS) continue;
    const quem = identidade(b);
    // Um evento atrasado pode mudar o início do bloqueio já avisado: por isso a busca por faixa.
    const [recente] = await tx
      .select({ quando: avisados.quando })
      .from(avisados)
      .where(
        and(
          eq(avisados.tipo, "bloqueio"),
          eq(avisados.referencia, quem),
          gt(avisados.quando, new Date(b.inicio.getTime() - REPETIR_CONTA_MS)),
          lte(avisados.quando, new Date(b.inicio.getTime() + JANELA_MS)),
        ),
      )
      .limit(1);
    if (recente || !(await primeiraVez(tx, "bloqueio", quem, b.inicio))) continue;
    itens.push({
      titulo: `Conta bloqueada: ${b.conta}`,
      linhas: [
        `Quando: ${dataHora(b.inicio)}`,
        `Computador: ${b.maquina ?? "não informado pelo Windows"}`,
        `Registrado em: ${b.servidores.join(", ")}`,
        ...(b.desbloqueio ? [`Já desbloqueada em ${dataHora(b.desbloqueio.em)}`] : []),
      ],
    });
  }
  return itens;
}

async function novosGraves(tx: BdOuTransacao, desde: Date) {
  const linhas = await tx
    .select({ evento: eventos, servidor: servidores.nome })
    .from(eventos)
    .innerJoin(servidores, eq(servidores.id, eventos.servidorId))
    .where(
      and(
        inArray(eventos.eventoId, LOGS_APAGADOS_E_QUEDAS),
        gte(eventos.ocorridoEm, desde),
        // No log de Segurança, só o 1102 é um destes: os outros números são do log do sistema.
        or(eq(eventos.canal, "System"), eq(eventos.eventoId, 1102)),
      ),
    )
    .orderBy(desc(eventos.ocorridoEm))
    .limit(MAXIMO_POR_EMAIL);
  const itens: Item[] = [];
  for (const { evento: e, servidor } of linhas.reverse()) {
    if (!(await primeiraVez(tx, "grave", `${e.servidorId}/${e.canal}/${e.registro}`, e.ocorridoEm))) continue;
    const { titulo } = descrever({ ...e, alvo: e.alvoNome, autor: e.autorNome, computador: e.maquina });
    itens.push({
      titulo: `${titulo}: ${servidor}`,
      linhas: [`Quando: ${dataHora(e.ocorridoEm)}`, ...(e.autorNome ? [`Por: ${e.autorNome}`] : [])],
    });
  }
  return itens;
}

async function mudancasNosServidores(tx: BdOuTransacao, semSinalMinutos: number, agora: Date) {
  const itens: Item[] = [];
  const jaAvisados = new Map((await tx.select({ id: servidores.id, problema: servidores.problemaAvisado }).from(servidores)).map((s) => [s.id, s.problema]));
  // "agora" deixa de fora as lacunas antigas: elas não têm um fim que dê para avisar.
  for (const s of await lerSituacao(tx, agora, agora.getTime())) {
    // Recém-cadastrado: o agente ainda vai ser instalado.
    if (!s.ultimoSinalEm) continue;
    const semSinal = agora.getTime() - s.ultimoSinalEm.getTime() > semSinalMinutos * MINUTO_MS;
    const problema = semSinal ? "sem_sinal" : s.falhasDeColeta.length > 0 ? "coleta" : null;
    if (problema === jaAvisados.get(s.id)) continue;
    await tx.update(servidores).set({ problemaAvisado: problema }).where(eq(servidores.id, s.id));
    if (problema) itens.push({ titulo: `${semSinal ? "Servidor sem sinal" : "Problema na coleta"}: ${s.nome}`, linhas: s.falhasDeColeta });
    else itens.push({ titulo: `Servidor voltou ao normal: ${s.nome}`, linhas: [`Último sinal: ${dataHora(s.ultimoSinalEm)}`] });
  }
  return itens;
}

export function montarEmail(itens: Item[], endereco: string | undefined) {
  const mostrados = itens.slice(0, MAXIMO_POR_EMAIL);
  const partes = mostrados.map(({ titulo, linhas }) => [titulo, ...linhas.map((l) => `  ${l}`)].join("\n"));
  if (itens.length > mostrados.length) partes.push(`E mais ${itens.length - mostrados.length}. Veja todos no Observador.`);
  if (endereco) partes.push(`Abrir o Observador: https://${endereco}/`);
  partes.push("Aviso automático. Para mudar o que chega, peça a um administrador do Observador.");
  return {
    assunto: `[Observador] ${itens.length === 1 ? itens[0].titulo : `${itens.length} avisos: ${itens[0].titulo} e mais`}`.replace(/\s+/g, " ").slice(0, 150),
    texto: `${partes.join("\n\n")}\n`,
  };
}

/**
 * Procura o que é novo e põe um e-mail na fila. "ligadoHa" é há quanto tempo o worker roda: logo depois
 * de o Observador voltar, os agentes ainda estão se reconectando e pareceriam sem sinal.
 */
export async function procurarAvisos(bd: Bd, ligadoHaMs: number, agora = new Date()) {
  return bd.transaction(async (tx) => {
    const c = await lerConfiguracoes(tx);
    const ligado = c.avisosPara.length > 0 && (await lerContaEmail(tx)) !== null;
    if (!ligado || !c.avisarServidores) await tx.update(servidores).set({ problemaAvisado: null }).where(inArray(servidores.problemaAvisado, ["sem_sinal", "coleta"]));
    if (!ligado) return 0;
    const desde = new Date(Math.max(c.avisosDesde.getTime(), agora.getTime() - VALIDADE_MS));
    const itens = [
      ...(c.avisarServidores && ligadoHaMs > c.semSinalMinutos * MINUTO_MS ? await mudancasNosServidores(tx, c.semSinalMinutos, agora) : []),
      ...(c.avisarGraves ? await novosGraves(tx, desde) : []),
      ...(c.avisarBloqueios ? await novosBloqueios(tx, desde, agora) : []),
    ];
    if (itens.length > 0) await tx.insert(avisos).values(montarEmail(itens, process.env.ENDERECO));
    return itens.length;
  });
}

/** Envia o que está na fila. Se falhar, tenta de novo com intervalos crescentes, por um dia. */
export async function enviarPendentes(bd: Bd, abrir: () => Promise<Enviar>, agora = new Date()) {
  const { avisosPara } = await lerConfiguracoes(bd);
  if (avisosPara.length === 0 || !(await lerContaEmail(bd))) return;
  const pendentes = await bd
    .select()
    .from(avisos)
    .where(and(isNull(avisos.enviadoEm), lte(avisos.proximaEm, agora), gt(avisos.criadoEm, new Date(agora.getTime() - VALIDADE_MS))))
    .orderBy(asc(avisos.id))
    .limit(10);
  for (const a of pendentes) {
    const tentativas = a.tentativas + 1;
    try {
      await (await abrir())({ para: avisosPara, assunto: a.assunto, texto: a.texto });
      await bd.update(avisos).set({ enviadoEm: new Date(), tentativas, erro: null }).where(eq(avisos.id, a.id));
    } catch (erro) {
      const texto = (erro instanceof Error ? erro.message : String(erro)).slice(0, 300);
      const proximaEm = new Date(agora.getTime() + Math.min(2 ** (tentativas - 1), 60) * MINUTO_MS);
      await bd.update(avisos).set({ tentativas, erro: texto, proximaEm }).where(eq(avisos.id, a.id));
      console.error("Falha ao enviar aviso por e-mail:", texto);
      return;
    }
  }
}

export async function limparAvisos(bd: Bd, vencidosAntesDe: Date, agora: Date) {
  await bd.delete(avisos).where(lt(avisos.criadoEm, vencidosAntesDe));
  await bd.delete(avisados).where(lt(avisados.quando, new Date(agora.getTime() - 3 * VALIDADE_MS)));
}

export const situacaoDoAviso = (a: { enviadoEm: Date | null; criadoEm: Date; erro: string | null }, agora = Date.now()) =>
  a.enviadoEm ? "enviado" : agora - a.criadoEm.getTime() > VALIDADE_MS ? "desistiu" : a.erro ? "tentando" : "na fila";

export const listarAvisos = (bd: Bd, limite = 5) =>
  bd
    .select({ id: avisos.id, criadoEm: avisos.criadoEm, assunto: avisos.assunto, enviadoEm: avisos.enviadoEm, erro: avisos.erro })
    .from(avisos)
    .orderBy(desc(avisos.id))
    .limit(limite);
