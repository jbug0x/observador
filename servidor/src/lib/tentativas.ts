// Freio contra adivinhação de senha, em memória: basta porque o app roda em um só processo.
const JANELA_MS = 15 * 60 * 1000;
/** Por endereço, para um atacante não conseguir trancar a conta de quem usa outro computador. */
const MAXIMO_POR_ENDERECO = 5;
/** Contra tentativas espalhadas por vários endereços. */
const MAXIMO_POR_LOGIN = 30;

/** No AD, cada senha errada também conta para o bloqueio da conta: os limites ficam abaixo do usual, que é 5. */
export const LIMITES_AD = { porEndereco: 3, porLogin: 4 };

export function criarFreio({ porEndereco, porLogin } = { porEndereco: MAXIMO_POR_ENDERECO, porLogin: MAXIMO_POR_LOGIN }) {
  const contagens = new Map<string, { total: number; desde: number }>();

  function somar(chave: string, agora: number) {
    const atual = contagens.get(chave);
    if (!atual || agora - atual.desde >= JANELA_MS) {
      contagens.set(chave, { total: 1, desde: agora });
      return 1;
    }
    return ++atual.total;
  }

  return {
    /** Conta a tentativa antes de conferir a senha, para pedidos simultâneos não escaparem. */
    permitir(login: string, ip: string | null, agora = Date.now()) {
      if (contagens.size > 10_000) {
        for (const [chave, { desde }] of contagens) if (agora - desde >= JANELA_MS) contagens.delete(chave);
      }
      const enderecoLivre = somar(`${ip}|${login}`, agora) <= porEndereco;
      return somar(login, agora) <= porLogin && enderecoLivre;
    },
    acertou(login: string, ip: string | null) {
      contagens.delete(`${ip}|${login}`);
      contagens.delete(login);
    },
  };
}
