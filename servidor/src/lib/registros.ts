import { and, desc, eq, gt, lt, sql } from "drizzle-orm";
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
  bloqueios_consultados: "Consultou bloqueios",
  bloqueio_aberto: "Abriu um bloqueio",
} as const;
export type Acao = keyof typeof ACOES;

export type Autor = { usuarioId: number | null; ip: string | null };

export async function registrar(bd: BdOuTransacao, autor: Autor, acao: Acao, detalhes: Record<string, string> = {}) {
  await bd.insert(registrosAcesso).values({ ...autor, acao, detalhes });
}

const REPETICAO_MS = 5 * 60 * 1000;

/** Registra uma consulta, sem repetir quando a pessoa só recarrega a mesma tela. */
export async function registrarConsulta(bd: Bd, autor: Autor & { usuarioId: number }, acao: Acao, detalhes: Record<string, string>, repeticaoMs = REPETICAO_MS) {
  const [repetida] = await bd
    .select({ id: registrosAcesso.id })
    .from(registrosAcesso)
    .where(
      and(
        eq(registrosAcesso.usuarioId, autor.usuarioId),
        eq(registrosAcesso.acao, acao),
        sql`${registrosAcesso.detalhes} = ${JSON.stringify(detalhes)}::jsonb`,
        gt(registrosAcesso.ocorridoEm, new Date(Date.now() - repeticaoMs)),
      ),
    )
    .limit(1);
  if (!repetida) await registrar(bd, autor, acao, detalhes);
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
