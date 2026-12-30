import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Bd } from "@/db/conexao";
import { servidores } from "@/db/schema";
import { ErroDeUso, validar } from "./erros";
import { registrar, type Autor } from "./registros";

const esquemaNome = z.string().trim().min(1, "Informe o nome do servidor.").max(100, "Use até 100 caracteres no nome.");
const NOME_REPETIDO = "Já existe um servidor com esse nome.";

// O token tem 256 bits aleatórios, então um hash rápido basta (não é uma senha).
const hashDoToken = (token: string) => createHash("sha256").update(token).digest("hex");
const gerarToken = () => `obs_${randomBytes(32).toString("base64url")}`;

export const listarServidores = (bd: Bd) =>
  bd
    .select({
      id: servidores.id,
      nome: servidores.nome,
      ativo: servidores.ativo,
      versao: servidores.versaoAgente,
      ultimoSinalEm: servidores.ultimoSinalEm,
    })
    .from(servidores)
    .orderBy(asc(servidores.nome));

/** Cadastra um servidor. O token só existe nesta resposta: o banco guarda apenas o hash. */
export async function criarServidor(bd: Bd, nome: string, autor: Autor = { usuarioId: null, ip: null }) {
  const limpo = validar(esquemaNome, nome);
  const token = gerarToken();
  return bd.transaction(async (tx) => {
    const [servidor] = await tx
      .insert(servidores)
      .values({ nome: limpo, tokenHash: hashDoToken(token) })
      .onConflictDoNothing()
      .returning({ id: servidores.id, nome: servidores.nome });
    if (!servidor) throw new ErroDeUso(NOME_REPETIDO);
    await registrar(tx, autor, "servidor_criado", { servidor: limpo });
    return { ...servidor, token };
  });
}

/** Desativado, o servidor some das telas e o agente dele é recusado. Os eventos já guardados ficam. */
export async function alterarServidor(bd: Bd, autor: Autor, id: number, dados: { nome: string; ativo: boolean }) {
  const nome = validar(esquemaNome, dados.nome);
  await bd.transaction(async (tx) => {
    const [atual] = await tx.select().from(servidores).where(eq(servidores.id, id)).for("update");
    if (!atual) throw new ErroDeUso("Servidor não encontrado.");
    const [outro] = await tx
      .select({ id: servidores.id })
      .from(servidores)
      .where(and(sql`lower(${servidores.nome}) = lower(${nome})`, ne(servidores.id, id)));
    if (outro) throw new ErroDeUso(NOME_REPETIDO);
    const mudancas: Record<string, string> = {};
    if (nome !== atual.nome) mudancas.nome = `de ${atual.nome} para ${nome}`;
    if (dados.ativo !== atual.ativo) mudancas["situação"] = dados.ativo ? "reativado" : "desativado";
    if (Object.keys(mudancas).length === 0) return;
    const problemaAvisado = dados.ativo === atual.ativo ? atual.problemaAvisado : null;
    await tx.update(servidores).set({ nome, ativo: dados.ativo, problemaAvisado }).where(eq(servidores.id, id));
    await registrar(tx, autor, "servidor_alterado", { servidor: nome, ...mudancas });
  });
}

/** O token anterior deixa de valer na hora. */
export async function trocarToken(bd: Bd, autor: Autor, id: number) {
  const token = gerarToken();
  return bd.transaction(async (tx) => {
    const [servidor] = await tx
      .update(servidores)
      .set({ tokenHash: hashDoToken(token) })
      .where(eq(servidores.id, id))
      .returning({ nome: servidores.nome });
    if (!servidor) throw new ErroDeUso("Servidor não encontrado.");
    await registrar(tx, autor, "token_trocado", { servidor: servidor.nome });
    return { nome: servidor.nome, token };
  });
}

/** Descobre o servidor pelo cabeçalho "Authorization: Bearer <token>". */
export async function autenticarAgente(bd: Bd, autorizacao: string | null) {
  const token = /^Bearer (obs_[\w-]{43})$/.exec(autorizacao ?? "")?.[1];
  if (!token) return null;
  const [servidor] = await bd
    .select({ id: servidores.id, nome: servidores.nome })
    .from(servidores)
    .where(and(eq(servidores.tokenHash, hashDoToken(token)), eq(servidores.ativo, true)));
  return servidor ?? null;
}
