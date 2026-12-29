// O que os códigos do Windows querem dizer, em linguagem comum.

const KERBEROS: Record<string, string> = {
  "0x6": "Conta não existe",
  "0x12": "Conta bloqueada, desativada ou vencida",
  "0x17": "Senha vencida",
  "0x18": "Senha errada",
  "0x25": "Relógio do computador fora de hora",
};

const NTLM_E_LOGON: Record<string, string> = {
  "0xc0000064": "Conta não existe",
  "0xc000006a": "Senha errada",
  "0xc000006d": "Login ou senha incorretos",
  "0xc000006f": "Fora do horário permitido",
  "0xc0000070": "Computador não permitido para a conta",
  "0xc0000071": "Senha vencida",
  "0xc0000072": "Conta desativada",
  "0xc0000193": "Conta vencida",
  "0xc0000224": "Precisa trocar a senha",
  "0xc0000234": "Conta bloqueada",
};

export const EVENTOS_DE_FALHA = [4625, 4768, 4771, 4776] as const;

const ORIGEM: Record<number, string> = {
  4625: "Logon no próprio servidor",
  4768: "Kerberos",
  4771: "Kerberos",
  4776: "NTLM",
};

export const tipoDaFalha = (eventoId: number) => ORIGEM[eventoId] ?? `Evento ${eventoId}`;

export function motivoDaFalha(eventoId: number, codigo: string | null) {
  if (!codigo) return "Motivo não informado";
  const tabela = eventoId === 4768 || eventoId === 4771 ? KERBEROS : NTLM_E_LOGON;
  return tabela[codigo] ?? `Código ${codigo}`;
}
