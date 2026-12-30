// O filtro da tela Logs. Vive no endereço da página: dá para guardar, salvar e exportar o mesmo filtro.
import { dataHora, lerLocal } from "./datas";
import type { FiltroDeEventos, TipoDeEvento } from "./eventos";
import { MOTIVOS_DE_FALHA, VIAS, type Via } from "./explicacoes";
import { inicioDoPeriodo, PERIODOS, type Periodo } from "./periodos";

export const TIPOS: Record<TipoDeEvento, string> = {
  falhas: "Falhas de login",
  logins: "Logins certos",
  bloqueios: "Bloqueios",
  alteracoes: "Alterações",
  sistema: "Sistema",
};
export const ESCOLHER = "escolher";

export type FiltroDoLog = {
  periodo: Periodo | typeof ESCOLHER;
  /** Data e hora locais, como o navegador escreve: 2026-01-15T08:30. */
  de: string;
  ate: string;
  /** Vazio: todos os que o papel vê. */
  tipos: TipoDeEvento[];
  servidor: number | null;
  conta: string;
  origem: string;
  motivo: string;
  via: Via | "";
  evento: number | null;
};

export function lerFiltroDoLog(busca: URLSearchParams): FiltroDoLog {
  const texto = (nome: string) => (busca.get(nome) ?? "").trim().slice(0, 100);
  const inteiro = (nome: string, maximo: number) => {
    const n = /^\d{1,10}$/.test(texto(nome)) ? Number(texto(nome)) : 0;
    return n > 0 && n <= maximo ? n : null;
  };
  const instante = (nome: string) => (lerLocal(texto(nome)) ? texto(nome) : "");
  const [de, ate] = [instante("de"), instante("ate")];
  const periodo = texto("periodo");
  const via = texto("via");
  return {
    periodo: periodo === ESCOLHER && (de || ate) ? ESCOLHER : Object.hasOwn(PERIODOS, periodo) ? (periodo as Periodo) : "24h",
    de: periodo === ESCOLHER ? de : "",
    ate: periodo === ESCOLHER ? ate : "",
    tipos: (Object.keys(TIPOS) as TipoDeEvento[]).filter((t) => busca.getAll("tipo").includes(t)),
    servidor: inteiro("servidor", 2 ** 31 - 1),
    conta: texto("conta"),
    origem: texto("origem"),
    motivo: MOTIVOS_DE_FALHA.includes(texto("motivo")) ? texto("motivo") : "",
    via: Object.hasOwn(VIAS, via) ? (via as Via) : "",
    evento: inteiro("evento", 65535),
  };
}

/** Sempre na mesma ordem e só com o que foi preenchido. */
export function escreverFiltro(f: FiltroDoLog) {
  const busca = new URLSearchParams({ periodo: f.periodo });
  for (const nome of ["de", "ate"] as const) if (f[nome]) busca.set(nome, f[nome]);
  for (const t of f.tipos) busca.append("tipo", t);
  for (const nome of ["servidor", "conta", "origem", "motivo", "via", "evento"] as const) if (f[nome]) busca.set(nome, String(f[nome]));
  return busca.toString();
}

/** Do filtro da tela para a consulta. Só passam os tipos que o papel pode ver. */
export function paraConsulta(f: FiltroDoLog, permitidos: TipoDeEvento[]): FiltroDeEventos {
  const escolhido = f.periodo === ESCOLHER;
  const ate = escolhido ? lerLocal(f.ate) : null;
  return {
    tipos: f.tipos.length > 0 ? permitidos.filter((t) => f.tipos.includes(t)) : permitidos,
    servidorId: f.servidor ?? undefined,
    desde: escolhido ? (lerLocal(f.de) ?? undefined) : inicioDoPeriodo(f.periodo as Periodo),
    // O minuto escolhido entra inteiro.
    ate: ate ? new Date(ate.getTime() + 59_999) : undefined,
    contaCom: f.conta || undefined,
    origemCom: f.origem || undefined,
    motivo: f.motivo || undefined,
    via: f.via || undefined,
    eventoId: f.evento ?? undefined,
  };
}

/** O filtro em palavras, para os registros de acesso. */
export function descreverFiltro(f: FiltroDoLog, servidor: string | null) {
  const instante = (texto: string) => {
    const data = lerLocal(texto);
    return data ? dataHora(data) : "sem limite";
  };
  return Object.fromEntries(
    Object.entries({
      período: f.periodo === ESCOLHER ? `de ${instante(f.de)} até ${instante(f.ate)}` : PERIODOS[f.periodo].rotulo.toLowerCase(),
      tipos: f.tipos.map((t) => TIPOS[t].toLowerCase()).join(" e "),
      servidor: servidor ?? (f.servidor ? String(f.servidor) : ""),
      conta: f.conta,
      origem: f.origem,
      motivo: f.motivo,
      caminho: f.via && VIAS[f.via],
      evento: f.evento ? String(f.evento) : "",
    }).filter(([, valor]) => valor),
  );
}
