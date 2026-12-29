const HORA_MS = 60 * 60 * 1000;

export const PERIODOS = {
  "24h": { rotulo: "Últimas 24 horas", ms: 24 * HORA_MS },
  "7d": { rotulo: "Últimos 7 dias", ms: 7 * 24 * HORA_MS },
  "30d": { rotulo: "Últimos 30 dias", ms: 30 * 24 * HORA_MS },
  "90d": { rotulo: "Últimos 90 dias", ms: 90 * 24 * HORA_MS },
} as const;
export type Periodo = keyof typeof PERIODOS;

export const lerPeriodo = (texto: unknown, padrao: Periodo = "7d"): Periodo =>
  typeof texto === "string" && Object.hasOwn(PERIODOS, texto) ? (texto as Periodo) : padrao;

export const inicioDoPeriodo = (periodo: Periodo, agora = Date.now()) => new Date(agora - PERIODOS[periodo].ms);
