const guardados = new Map<string, { ate: number; valor: Promise<unknown> }>();
const MAXIMO = 500;

/** Reaproveita por alguns instantes o resultado de uma consulta, para várias telas abertas custarem uma só. */
export function lembrar<T>(chave: string, ms: number, buscar: () => Promise<T>): Promise<T> {
  const agora = Date.now();
  const atual = guardados.get(chave);
  if (atual && atual.ate > agora) return atual.valor as Promise<T>;
  if (guardados.size >= MAXIMO) guardados.clear();
  const valor = buscar();
  guardados.set(chave, { ate: agora + ms, valor });
  valor.catch(() => guardados.delete(chave));
  return valor;
}
