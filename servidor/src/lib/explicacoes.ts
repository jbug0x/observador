// O que os códigos do Windows querem dizer, em linguagem comum.

import { CANAL_DE_IMPRESSAO, parametro, SEM_ERRO } from "./normalizar";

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

/** O 4768 e o 4776 também registram o login que deu certo: aí o código é zero. */
export const EVENTOS_DE_FALHA = [4625, 4768, 4771, 4776] as const;
const LOGON_CERTO = 4624;
const COM_CODIGO_ZERO = [4768, 4776];
export const EVENTOS_DE_LOGIN = [LOGON_CERTO, ...COM_CODIGO_ZERO] as const;
export const loginCerto = (eventoId: number, codigo: string | null) => eventoId === LOGON_CERTO || (COM_CODIGO_ZERO.includes(eventoId) && codigo === SEM_ERRO);

const TIPO_DE_LOGON: Record<string, string> = {
  "2": "No próprio servidor",
  "3": "Acesso pela rede",
  "4": "Tarefa agendada",
  "5": "Serviço do Windows",
  "7": "Desbloqueio de tela",
  "8": "Rede, com senha em texto simples",
  "10": "Área de trabalho remota",
};

/** Os motivos que dá para escolher em um filtro. Kerberos e NTLM têm códigos próprios para o mesmo motivo. */
export const MOTIVOS_DE_FALHA = [...new Set([...Object.values(KERBEROS), ...Object.values(NTLM_E_LOGON)])].sort((a, b) => a.localeCompare(b, "pt-BR"));
export function codigosDoMotivo(motivo: string) {
  const de = (tabela: Record<string, string>) => Object.keys(tabela).filter((codigo) => tabela[codigo] === motivo);
  return { kerberos: de(KERBEROS), ntlm: de(NTLM_E_LOGON) };
}

export const VIAS = {
  kerberos: "Kerberos",
  ntlm: "NTLM",
  ldap: "LDAP (sistema ligado ao AD)",
  radius: "RADIUS (Wi-Fi ou VPN)",
  tela: "Tela do próprio servidor",
} as const;
export type Via = keyof typeof VIAS;

/** Por onde a pessoa ou o sistema entrou ou tentou entrar. */
export function viaDoLogin(eventoId: number, dados: Record<string, string>) {
  const processo = dados.LogonProcessName?.trim();
  const tipoLogon = dados.LogonType;
  if (eventoId === 4768 || eventoId === 4771) return "Kerberos";
  if (eventoId === 4776) return "NTLM";
  if (processo === "CHAP") return VIAS.radius;
  if (processo === "Advapi" && dados.ProcessName?.toLowerCase().endsWith("lsass.exe")) return VIAS.ldap;
  if (processo === "NtLmSsp" && tipoLogon === "3") return "NTLM, pela rede";
  return TIPO_DE_LOGON[tipoLogon ?? ""] ?? "Logon no servidor";
}

/** Computador e endereço, o que houver. */
export const origemDoLogin = ({ computador, ip }: { computador: string | null; ip: string | null }) =>
  computador && ip ? `${computador} (${ip})` : (computador ?? ip);

export function motivoDaFalha(eventoId: number, codigo: string | null) {
  if (!codigo) return "Motivo não informado";
  const tabela = eventoId === 4768 || eventoId === 4771 ? KERBEROS : NTLM_E_LOGON;
  return tabela[codigo] ?? `Código ${codigo}`;
}

const TITULOS: Record<number, string> = {
  4740: "Conta bloqueada",
  4767: "Conta desbloqueada",
  4720: "Conta criada",
  4722: "Conta ativada",
  4723: "Troca da própria senha",
  4724: "Senha redefinida",
  4725: "Conta desativada",
  4726: "Conta excluída",
  4738: "Conta alterada",
  4781: "Conta renomeada",
  4727: "Grupo criado",
  4731: "Grupo criado",
  4754: "Grupo criado",
  4728: "Entrou em um grupo",
  4732: "Entrou em um grupo",
  4756: "Entrou em um grupo",
  4729: "Saiu de um grupo",
  4733: "Saiu de um grupo",
  4757: "Saiu de um grupo",
  4730: "Grupo excluído",
  4734: "Grupo excluído",
  4758: "Grupo excluído",
  4719: "Política de auditoria alterada",
  4739: "Política do domínio alterada",
  4741: "Computador criado no AD",
  4742: "Computador alterado no AD",
  4743: "Computador excluído do AD",
  5136: "Objeto do AD alterado",
  5137: "Objeto do AD criado",
  5141: "Objeto do AD excluído",
  1102: "Log de Segurança apagado",
  104: "Log do Windows apagado",
  7045: "Serviço instalado",
  41: "Reiniciou sem desligar corretamente",
  6008: "Desligamento inesperado",
  1074: "Reinício ou desligamento pedido",
  7031: "Serviço parou de repente",
  7034: "Serviço parou de repente",
  7: "Disco com setor defeituoso",
  11: "Erro no controlador de disco",
  52: "Disco prestes a falhar",
  153: "Disco demorou e a operação foi repetida",
  55: "Sistema de arquivos corrompido",
  131: "Sistema de arquivos corrompido, sem reparo automático",
  140: "Falha ao gravar no disco",
  25: "Versões anteriores apagadas por falta de espaço",
  36: "Versões anteriores apagadas pelo limite de espaço",
};
const TITULOS_DE_IMPRESSAO: Record<number, string> = {
  372: "Documento não impresso",
  314: "Impressão parou no meio",
  315: "Impressora não compartilhada",
  319: "Impressora sem driver",
  320: "Impressora sem porta",
  361: "Impressora não abriu a porta",
  367: "Impressora não iniciou",
  215: "Driver de impressora não instalado",
  808: "Spooler recusou um módulo",
  99: "Spooler parou por erro grave",
  363: "Spooler não iniciou",
};
/** Falhas que dizem respeito a uma impressora. */
export const FALHAS_DE_IMPRESSORA = [372, 314, 315, 319, 320, 361, 367] as const;
export const ERROS_DE_DISCO = [7, 11, 52, 55, 131, 140, 153] as const;
const MEMBROS = new Set([4728, 4729, 4732, 4733, 4756, 4757]);
const GRAVES = new Set([4740, 1102, 104, 41, 6008, 7, 52, 55, 131, 140]);

export type Descricao = {
  titulo: string;
  /** Conta, grupo, serviço, impressora ou objeto do evento. */
  quem: string | null;
  detalhe: string;
  tom: "falha" | "alerta" | "ok" | "neutro";
};

/** "CN=Maria Teste,OU=..." vira "Maria Teste". */
const nomeDoObjeto = (dn: string | undefined) => (dn && dn !== "-" ? (/^(?:CN|OU|DC)=((?:\\.|[^,])+)/i.exec(dn)?.[1] ?? dn).replace(/\\(.)/g, "$1") : null);

const DO_DISCO = new Set<number>([...ERROS_DE_DISCO, 25, 36]);
/** O NTFS informa a letra; o driver de disco, só o dispositivo. */
const discoDoEvento = (dados: Record<string, string>) => dados.DriveName || dados.VolumeName || dados.DeviceName || dados.VolumeId || dados["1"] || null;

/** Conta em uma linha o que aconteceu. */
export function descrever(e: {
  canal: string;
  eventoId: number;
  codigo: string | null;
  alvo: string | null;
  autor: string | null;
  computador: string | null;
  ip: string | null;
  dados: Record<string, string>;
}): Descricao {
  const { eventoId, dados } = e;
  const juntar = (...partes: (string | null | undefined | false)[]) => partes.filter(Boolean).join(" · ");
  const por = e.autor && `por ${e.autor}`;

  const certo = e.canal === "Security" && loginCerto(eventoId, e.codigo);
  if (certo || (e.canal === "Security" && (EVENTOS_DE_FALHA as readonly number[]).includes(eventoId))) {
    const origem = origemDoLogin(e);
    return {
      titulo: certo ? "Entrou" : motivoDaFalha(eventoId, e.codigo),
      quem: e.alvo,
      detalhe: juntar(origem ? `de ${origem}` : "origem não informada", viaDoLogin(eventoId, dados)),
      tom: certo ? "ok" : "alerta",
    };
  }
  if (e.canal === CANAL_DE_IMPRESSAO) {
    const erro = eventoId === 372 ? parametro(dados, 10) : null;
    return {
      titulo: TITULOS_DE_IMPRESSAO[eventoId] ?? `Evento ${eventoId}`,
      quem: e.alvo,
      detalhe: juntar(e.autor && `de ${e.autor}`, e.computador && `a partir de ${e.computador}`, erro && erro !== "0" && `código ${erro}`),
      tom: eventoId === 99 || eventoId === 363 ? "falha" : "alerta",
    };
  }
  const titulo = TITULOS[eventoId] ?? `Evento ${eventoId}`;
  const tom = GRAVES.has(eventoId) ? "falha" : e.canal === "Security" ? "ok" : "neutro";
  if (e.canal !== "Security") {
    if (eventoId === 7045) return { titulo, quem: dados.ServiceName ?? null, detalhe: dados.ImagePath ?? "", tom: "alerta" };
    // O 1074 traz nomes (param1...) ou só a posição (1...), conforme a versão do Windows.
    if (eventoId === 1074) {
      const campo = (n: number) => dados[`param${n}`] ?? dados[n];
      return { titulo, quem: campo(7) ?? null, detalhe: juntar(campo(5), campo(3)), tom: "alerta" };
    }
    if (eventoId === 7031 || eventoId === 7034) return { titulo, quem: parametro(dados, 1), detalhe: "", tom: "alerta" };
    if (DO_DISCO.has(eventoId)) return { titulo, quem: discoDoEvento(dados), detalhe: "", tom: tom === "falha" ? tom : "alerta" };
    return { titulo, quem: null, detalhe: "", tom };
  }
  if (eventoId === 4740) return { titulo, quem: e.alvo, detalhe: e.computador ? `a partir de ${e.computador}` : "computador não informado", tom };
  if (MEMBROS.has(eventoId)) {
    return { titulo, quem: nomeDoObjeto(dados.MemberName) ?? dados.MemberSid ?? null, detalhe: juntar(e.alvo && `grupo ${e.alvo}`, por), tom };
  }
  if (eventoId === 4781) return { titulo, quem: dados.OldTargetUserName ?? e.alvo, detalhe: juntar(dados.NewTargetUserName && `agora ${dados.NewTargetUserName}`, por), tom };
  if (eventoId >= 5136 && eventoId <= 5141) return { titulo, quem: nomeDoObjeto(dados.ObjectDN), detalhe: juntar(dados.AttributeLDAPDisplayName, por), tom };
  return { titulo, quem: e.alvo, detalhe: por ?? "", tom };
}
