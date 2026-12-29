// Processador e memória do último minuto, só em memória: servem à tela ao vivo e não vão para o
// banco. Basta porque o app roda em um só processo. Ao reiniciar, a lista se enche de novo sozinha.
export type Pulso = { em: number; cpu: number | null; memoria: number | null };

export const MAXIMO_PULSOS = 60;
/** Sem pulso por este tempo, a tela volta a usar a medição por minuto. */
export const PULSO_VELHO_MS = 15_000;

// Páginas e rotas podem ficar em pacotes separados na montagem; o globalThis é comum a todos.
const guardado = globalThis as unknown as { pulsos?: Map<number, Pulso[]> };
const pulsos = (guardado.pulsos ??= new Map());

export function guardarPulso(servidorId: number, pulso: Pulso) {
  pulsos.set(servidorId, [...(pulsos.get(servidorId) ?? []), pulso].slice(-MAXIMO_PULSOS));
}

export function lerPulsos(servidorId: number, agora = Date.now()): Pulso[] {
  const lista = pulsos.get(servidorId) ?? [];
  return lista.length > 0 && agora - lista.at(-1)!.em < PULSO_VELHO_MS ? lista : [];
}

export const usoDaMemoria = (total: number | null, livre: number | null) =>
  total && livre !== null ? Math.max(0, (1 - livre / total) * 100) : null;
