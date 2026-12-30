// Exportação do log em CSV, no formato que o Excel em português abre direto.
import type { Bd } from "@/db/conexao";
import { TIPOS } from "./busca";
import { dataHora } from "./datas";
import { buscarEventos, tipoDoEvento, type FiltroDeEventos } from "./eventos";
import { descrever, loginCerto, origemDoLogin, viaDoLogin, EVENTOS_DE_FALHA } from "./explicacoes";

export const MAXIMO_EXPORTADO = 50_000;
const POR_LOTE = 2_000;
/** Folga ao buscar o lote seguinte, para não separar os dois registros de uma mesma tentativa. */
const FOLGA_MS = 1_000;

const COLUNAS = ["Data e hora", "Servidor", "Tipo", "Conta ou objeto", "O que aconteceu", "Detalhe", "Origem", "Caminho", "Código", "Evento do Windows", "SID", "Log", "Registro"];

/** Texto que uma planilha leria como fórmula vira texto comum: o nome de uma conta pode ser malicioso. */
export const celula = (valor: string | number | null | undefined) => {
  const texto = String(valor ?? "");
  return `"${(/^[\s]*[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto).replaceAll('"', '""')}"`;
};
const linha = (valores: (string | number | null | undefined)[]) => `${valores.map(celula).join(";")}\r\n`;

/** Em lotes, para não carregar tudo na memória. */
export async function* gerarCsv(bd: Bd, filtro: FiltroDeEventos, maximo = MAXIMO_EXPORTADO, porLote = POR_LOTE) {
  yield `\uFEFF${linha(COLUNAS)}`;
  let faltam = maximo;
  let antes: number | undefined;
  let anteriores = new Set<string>();
  while (faltam > 0) {
    const lote = await buscarEventos(bd, { ...filtro, antes }, porLote);
    const novos = lote.filter((e) => !anteriores.has(e.chave)).slice(0, faltam);
    if (novos.length > 0) {
      yield novos
        .map((e) => {
          const d = descrever(e);
          const deLogin = e.canal === "Security" && (loginCerto(e.eventoId, e.codigo) || (EVENTOS_DE_FALHA as readonly number[]).includes(e.eventoId));
          return linha([
            dataHora(e.em).replace(",", ""), e.servidor, TIPOS[tipoDoEvento(e)], d.quem, d.titulo, deLogin ? "" : d.detalhe,
            origemDoLogin(e), deLogin ? viaDoLogin(e.eventoId, e.dados) : "", e.codigo, e.eventoId, e.sid, e.canal, e.registro,
          ]);
        })
        .join("");
    }
    if (lote.length < porLote || novos.length === 0) return;
    faltam -= novos.length;
    anteriores = new Set(lote.map((e) => e.chave));
    antes = lote.at(-1)!.em.getTime() + FOLGA_MS;
  }
  yield linha([`Parou no limite de ${maximo.toLocaleString("pt-BR")} eventos, dos mais recentes. Para levar o resto, exporte um período menor de cada vez.`]);
}
