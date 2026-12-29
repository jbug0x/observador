export const FUSO = process.env.FUSO ?? "America/Sao_Paulo";

const formato = new Intl.DateTimeFormat("pt-BR", {
  timeZone: FUSO,
  dateStyle: "short",
  timeStyle: "medium",
});

const formatoHora = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" });
const formatoDia = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit" });

export const dataHora = (data: Date) => formato.format(data);
export const hora = (data: Date) => formatoHora.format(data);
export const dia = (data: Date) => formatoDia.format(data);
