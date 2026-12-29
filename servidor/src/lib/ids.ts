/** Lê um id vindo do endereço. Devolve null se não for um inteiro que o banco aceite. */
export function lerId(texto: unknown, maximo = 2 ** 31 - 1) {
  if (typeof texto !== "string" || !/^[1-9]\d{0,15}$/.test(texto)) return null;
  const id = Number(texto);
  return id <= maximo ? id : null;
}
