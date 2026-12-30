export const COOKIE_TEMA = "observador_tema";
export const TEMAS = { claro: "Claro", escuro: "Escuro", sistema: "Igual ao computador" } as const;
export type Tema = keyof typeof TEMAS;
export const lerTema = (texto: string | undefined): Tema => (texto && Object.hasOwn(TEMAS, texto) ? (texto as Tema) : "claro");
