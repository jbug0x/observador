const formato = new Intl.DateTimeFormat("pt-BR", {
  timeZone: process.env.FUSO ?? "America/Sao_Paulo",
  dateStyle: "short",
  timeStyle: "medium",
});

export const dataHora = (data: Date) => formato.format(data);
