const PALAVRAS_CURTAS = new Set(["de", "da", "do", "das", "dos", "e"]);

/** Iniciais do primeiro e do último nome. */
function iniciais(nome: string) {
  const partes = nome.split(/\s+/).filter((p) => p && !PALAVRAS_CURTAS.has(p.toLowerCase()));
  return [partes[0], partes.length > 1 ? partes.at(-1) : ""].map((p) => [...(p ?? "")][0] ?? "").join("").toUpperCase();
}

export function Avatar({ nome, apagado, grande }: { nome: string; apagado?: boolean; grande?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full font-medium ${grande ? "size-16 text-xl" : "size-12"} ${apagado ? "bg-linha text-suave" : "bg-ok text-sobre-ok"}`}
    >
      {iniciais(nome)}
    </span>
  );
}
