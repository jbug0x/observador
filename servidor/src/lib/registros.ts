import { and, desc, eq, lt } from "drizzle-orm";
import type { Bd, BdOuTransacao } from "@/db/conexao";
import { registrosAcesso, usuarios } from "@/db/schema";

export const ACOES = {
  entrou: "Entrou",
  entrada_recusada: "Tentativa de entrada recusada",
  saiu: "Saiu",
  senha_trocada: "Trocou a própria senha",
  usuario_criado: "Criou usuário",
  usuario_alterado: "Alterou usuário",
  senha_redefinida: "Redefiniu a senha de usuário",
} as const;
export type Acao = keyof typeof ACOES;

export type Autor = { usuarioId: number | null; ip: string | null };

export async function registrar(bd: BdOuTransacao, autor: Autor, acao: Acao, detalhes: Record<string, string> = {}) {
  await bd.insert(registrosAcesso).values({ ...autor, acao, detalhes });
}

export const POR_PAGINA = 50;

/** Do mais recente para o mais antigo. "antesDe" é o último id da página anterior. */
export async function listarRegistros(bd: Bd, filtro: { usuarioId?: number; antesDe?: number }) {
  const linhas = await bd
    .select({
      id: registrosAcesso.id,
      ocorridoEm: registrosAcesso.ocorridoEm,
      acao: registrosAcesso.acao,
      detalhes: registrosAcesso.detalhes,
      ip: registrosAcesso.ip,
      nome: usuarios.nome,
      login: usuarios.login,
    })
    .from(registrosAcesso)
    .leftJoin(usuarios, eq(usuarios.id, registrosAcesso.usuarioId))
    .where(
      and(
        filtro.usuarioId ? eq(registrosAcesso.usuarioId, filtro.usuarioId) : undefined,
        filtro.antesDe ? lt(registrosAcesso.id, filtro.antesDe) : undefined,
      ),
    )
    .orderBy(desc(registrosAcesso.id))
    .limit(POR_PAGINA + 1);
  return { linhas: linhas.slice(0, POR_PAGINA), temMais: linhas.length > POR_PAGINA };
}
