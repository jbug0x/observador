// Usado pelo proxy e pela autenticação. Em produção o prefixo __Host- obriga o navegador a só
// aceitar o cookie por HTTPS e só para este endereço.
export const EM_PRODUCAO = process.env.NODE_ENV === "production";
export const COOKIE_SESSAO = EM_PRODUCAO ? "__Host-observador" : "observador_dev";
