export const FUSO = process.env.FUSO ?? "America/Sao_Paulo";

const formato = new Intl.DateTimeFormat("pt-BR", {
  timeZone: FUSO,
  dateStyle: "short",
  timeStyle: "medium",
});

const formatoHora = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" });
const formatoSegundos = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit", second: "2-digit" });
const formatoDia = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit" });

const formatoPartes = new Intl.DateTimeFormat("sv-SE", { timeZone: FUSO, dateStyle: "short", timeStyle: "medium" });
/** Quanto o relógio local está à frente do UTC naquele instante. */
const diferenca = (ms: number) => Date.parse(`${formatoPartes.format(ms).replace(" ", "T")}Z`) - ms;

/** Lê "2026-01-15T08:30" no fuso configurado. */
export function lerLocal(texto: string) {
  if (!/^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(texto)) return null;
  const comoUtc = Date.parse(`${texto}:00Z`);
  if (Number.isNaN(comoUtc)) return null;
  // A segunda conta acerta os horários próximos de uma mudança de fuso.
  return new Date(comoUtc - diferenca(comoUtc - diferenca(comoUtc)));
}

export const dataHora = (data: Date) => formato.format(data);
export const hora = (data: Date, segundos = false) => (segundos ? formatoSegundos : formatoHora).format(data);
export const dia = (data: Date) => formatoDia.format(data);
/** Dia e hora, sem o ano. */
export const diaHora = (data: Date) => `${dia(data)} ${hora(data)}`;
