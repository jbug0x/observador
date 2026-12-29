/** Limite simples por janela fixa, em memória. Basta porque o app roda em um só processo. */
export function criarLimite(maximo: number, janelaMs: number) {
  const contagens = new Map<number, { inicio: number; total: number }>();
  return (chave: number, agora = Date.now()) => {
    const atual = contagens.get(chave);
    if (!atual || agora - atual.inicio >= janelaMs) {
      contagens.set(chave, { inicio: agora, total: 1 });
      return true;
    }
    atual.total += 1;
    return atual.total <= maximo;
  };
}
