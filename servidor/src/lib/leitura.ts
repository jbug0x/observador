// Lê o padrão das falhas de uma conta e diz, em linguagem comum, o que parece estar acontecendo.
// São regras simples sobre horário, origem e motivo. O texto nunca afirma mais do que os eventos mostram.

export type Tentativa = {
  em: number;
  motivo: string;
  via: string;
  /** Computador ou endereço de onde veio. */
  origem: string | null;
};

const SEGUNDO = 1000;
/** Tentativas mais próximas que isto são o mesmo momento: ninguém digita uma senha tão rápido. */
const MESMO_MOMENTO_MS = 2 * SEGUNDO;
const TOLERANCIA_MS = 2 * SEGUNDO;
/** Abaixo disto pode ser só alguém tentando de novo. */
const MENOR_INTERVALO_MS = 20 * SEGUNDO;
const REPETICOES = 3;

export function duracao(ms: number) {
  const s = Math.round(ms / SEGUNDO);
  if (s < 60) return `${s} s`;
  const min = Math.round(s / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "1 dia" : `${d} dias`;
}

/** Procura sinais de que é um programa, e não uma pessoa, que está tentando. */
export function lerRitmo(horarios: number[]) {
  const emOrdem = [...horarios].sort((a, b) => a - b);
  const momentos: { em: number; total: number }[] = [];
  for (const em of emOrdem) {
    const atual = momentos.at(-1);
    if (atual && em - atual.em < MESMO_MOMENTO_MS) atual.total++;
    else momentos.push({ em, total: 1 });
  }
  const juntas = momentos.filter((m) => m.total > 1).length;
  const intervalos = momentos.slice(1).map((m, i) => m.em - momentos[i].em).sort((a, b) => a - b);

  // Os até três intervalos que mais se repetem. Se explicam a maior parte, há um relógio por trás.
  let restantes = intervalos.filter((i) => i >= MENOR_INTERVALO_MS);
  const repetidos: number[] = [];
  let cobertos = 0;
  while (repetidos.length < 3) {
    let melhor: number[] = [];
    let inicio = 0;
    for (let fim = 0; fim < restantes.length; fim++) {
      while (restantes[fim] - restantes[inicio] > 2 * TOLERANCIA_MS) inicio++;
      if (fim - inicio + 1 > melhor.length) melhor = restantes.slice(inicio, fim + 1);
    }
    if (melhor.length < REPETICOES) break;
    repetidos.push(melhor[Math.floor(melhor.length / 2)]);
    cobertos += melhor.length;
    const [de, ate] = [melhor[0], melhor.at(-1)!];
    restantes = restantes.filter((i) => i < de || i > ate);
  }
  const regular = intervalos.length > 0 && cobertos / intervalos.length >= 0.6;
  return {
    momentos: momentos.length,
    /** Quase sempre mais de uma tentativa no mesmo instante. */
    emGrupo: juntas >= REPETICOES && juntas / momentos.length >= 0.6,
    intervalos: regular ? repetidos.sort((a, b) => a - b) : [],
  };
}

const MOTIVOS: Record<string, string> = {
  "Senha errada": "A conta existe, mas a senha enviada não confere.",
  "Login ou senha incorretos": "O Windows não aceitou o login ou a senha e não disse qual dos dois.",
  "Conta não existe": "Não há conta com esse nome no domínio. Pode ser erro de digitação, conta excluída ou renomeada.",
  "Conta bloqueada": "A conta já estava bloqueada. Nem a senha certa entra até o desbloqueio.",
  "Conta desativada": "A conta está desativada, mas algo ainda tenta usá-la.",
  "Conta vencida": "A conta passou da data de validade.",
  "Conta bloqueada, desativada ou vencida": "A conta não pode entrar no momento, mesmo com a senha certa.",
  "Senha vencida": "A senha passou do prazo e precisa ser trocada.",
  "Precisa trocar a senha": "A pessoa precisa criar uma senha nova antes de entrar.",
  "Fora do horário permitido": "A conta só pode entrar em horários definidos no AD.",
  "Computador não permitido para a conta": "A conta só pode entrar em computadores definidos no AD.",
  "Relógio do computador fora de hora": "O horário do computador está diferente do horário do servidor.",
};
export const explicarMotivo = (motivo: string): string | null => MOTIVOS[motivo] ?? null;

const DE_SENHA = new Set(["Senha errada", "Login ou senha incorretos", "Senha vencida", "Precisa trocar a senha"]);

const maisComum = <T extends string | null>(valores: T[]) => {
  const total = new Map<T, number>();
  for (const v of valores) total.set(v, (total.get(v) ?? 0) + 1);
  return [...total].sort((a, b) => b[1] - a[1])[0][0];
};
const enumerar = (itens: string[]) => (itens.length > 1 ? `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}` : itens[0]);

export type LoginCerto = { em: number; quando: string; via: string; origem: string | null };
export type Contexto = {
  outrasContas: number;
  trocaDeSenha: string | null;
  /** Do mais recente para o mais antigo. Nulo se os servidores ainda não enviam logins certos. */
  logins: LoginCerto[] | null;
};

export type Leitura = { titulo: string; sinais: string[]; conferir: string[] };

export function ler(tentativas: Tentativa[], contexto: Contexto): Leitura | null {
  if (tentativas.length === 0) return null;
  const motivo = maisComum(tentativas.map((t) => t.motivo));
  const via = maisComum(tentativas.map((t) => t.via));
  const origem = maisComum(tentativas.map((t) => t.origem));
  const origens = new Set(tentativas.map((t) => t.origem?.toLowerCase() ?? null)).size;
  const ritmo = lerRitmo(tentativas.map((t) => t.em));
  const automatico = ritmo.emGrupo || ritmo.intervalos.length > 0;
  const deSenha = DE_SENHA.has(motivo);
  const porLdap = via.startsWith("LDAP");
  const porRadius = via.startsWith("RADIUS");
  const lugar = origem ?? "origem não informada";

  const sinais: string[] = [];
  const explicacao = explicarMotivo(motivo);
  if (explicacao) sinais.push(explicacao);
  if (ritmo.intervalos.length > 0) sinais.push(`As tentativas se repetem em intervalos quase exatos: ${enumerar(ritmo.intervalos.map(duracao))}. Uma pessoa não teria esse ritmo.`);
  if (ritmo.emGrupo) sinais.push("Quase sempre chegam duas ou mais no mesmo instante, rápido demais para alguém digitar.");
  if (origens > 1) sinais.push(`Vieram de ${origens} origens diferentes. A mais comum é ${lugar}.`);
  if (porLdap) sinais.push(`Quem falou com o AD foi um sistema, em ${lugar}, e não o computador da pessoa. O AD não informa de qual aparelho ela usou esse sistema.`);
  else if (porRadius) sinais.push("Vieram do Wi-Fi ou da VPN. O Windows não informa qual aparelho tentou.");
  else if (origem === null) sinais.push("O Windows não informou de onde vieram.");
  else if (origens === 1) sinais.push(`Todas vieram de ${lugar}.`);
  if (contexto.outrasContas > 0) {
    const n = contexto.outrasContas;
    sinais.push(`${n === 1 ? "Outra conta também falhou" : `Outras ${n} contas também falharam`} a partir de ${lugar} no período.`);
  }
  if (deSenha && contexto.trocaDeSenha) sinais.push(`A senha da conta foi trocada em ${contexto.trocaDeSenha}. Algum aparelho ou sistema pode ter ficado com a antiga.`);

  const ultimaFalha = Math.max(...tentativas.map((t) => t.em));
  const primeiraFalha = Math.min(...tentativas.map((t) => t.em));
  const mesmoLugar = (l: LoginCerto) => l.via === via && l.origem?.toLowerCase() === origem?.toLowerCase();
  const ultimoLogin = contexto.logins?.[0];
  // Sem origem informada, não dá para saber se é o mesmo aparelho.
  const resolvido = origem !== null && Boolean(contexto.logins?.some((l) => l.em > ultimaFalha && mesmoLugar(l)));
  if (ultimoLogin) {
    sinais.push(`O último login certo foi em ${ultimoLogin.quando}, de ${ultimoLogin.origem ?? "origem não informada"}, por ${ultimoLogin.via}.`);
    if (!resolvido && deSenha && contexto.logins!.some((l) => l.em > primeiraFalha && !mesmoLugar(l))) {
      sinais.push("A conta entra por outro caminho enquanto esse falha. Isso indica que a senha atual funciona e que a errada está só ali.");
    }
  } else if (contexto.logins) sinais.push("Nenhum login certo desta conta foi registrado no período.");

  const conferir: string[] = [];
  if (motivo === "Conta não existe") conferir.push("Confira se a conta foi renomeada ou excluída e se o nome está escrito certo onde ela é usada.");
  if (porLdap) {
    conferir.push(`Descubra qual sistema roda em ${lugar}. O registro dele deve mostrar de onde a conta foi usada.`);
    if (deSenha) conferir.push("Procure a senha antiga salva em aparelhos e programas que usam esse sistema, como celular, e-mail ou aplicativo.");
  } else if (porRadius) {
    if (deSenha) conferir.push("No celular ou notebook da pessoa, esqueça a rede Wi-Fi ou a VPN e conecte de novo com a senha atual.");
  } else if (origem) {
    if (automatico) conferir.push(`Em ${lugar}, procure senha salva em unidades de rede, tarefas agendadas, serviços e no Gerenciador de Credenciais.`);
    else if (deSenha) conferir.push(`Pergunte à pessoa se foi ela que tentou entrar a partir de ${lugar}.`);
    else conferir.push(`Veja o que usa essa conta em ${lugar}.`);
  }
  if (contexto.outrasContas >= 3 && origem) conferir.push(`Se você não reconhece ${lugar}, investigue: pode ser alguém testando senhas de várias contas.`);
  if (!contexto.logins) conferir.push("Os servidores ainda não enviam os logins que deram certo. Pergunte à pessoa se ela está entrando normalmente.");
  else if (!ultimoLogin) conferir.push("Pergunte à pessoa se ela está conseguindo entrar.");

  let titulo: string;
  if (resolvido) titulo = "Parece resolvido: a conta entrou do mesmo lugar depois da última falha";
  else if (automatico && deSenha) titulo = "Parece uma senha antiga salva em algum lugar, tentando sozinha";
  else if (automatico) titulo = "Parece um programa tentando sozinho, e não uma pessoa";
  else if (tentativas.length <= 5 && deSenha) titulo = "Poucas tentativas: pode ser só erro de digitação";
  else titulo = "Não há um padrão claro de tentativa automática";
  return { titulo, sinais, conferir };
}
