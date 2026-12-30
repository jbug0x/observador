import "server-only";
import { ErroDeUso } from "./erros";

/** O que uma ação devolve ao formulário. */
export type EstadoForm = { erro?: string; sucesso?: string; segredo?: string; token?: string };

/** Mostra só os erros feitos para a pessoa; os demais seguem para a página de erro. */
export async function tentar(acao: () => Promise<EstadoForm>): Promise<EstadoForm> {
  try {
    return await acao();
  } catch (erro) {
    if (erro instanceof ErroDeUso) return { erro: erro.message };
    throw erro;
  }
}
