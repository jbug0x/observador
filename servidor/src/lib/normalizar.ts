// Tira dos campos originais do Windows o que as telas usam para buscar e agrupar.

export type DadosDoEvento = Record<string, string>;

export const SEM_ERRO = "0x0";

const VAZIOS = new Set(["", "-", "S-1-0-0", "::", "0.0.0.0"]);

/** Um IPv4 pode vir escrito como IPv6 (::ffff:192.0.2.1). Aqui fica sempre igual, para comparar. */
export const lerIp = (valor: string | null | undefined) => valor?.trim().replace(/^::ffff:/i, "").slice(0, 64) || null;

export function normalizar(canal: string, eventoId: number, dados: DadosDoEvento) {
  const campo = (...nomes: string[]) => {
    for (const nome of nomes) {
      const valor = dados[nome]?.trim();
      if (valor && !VAZIOS.has(valor)) return valor;
    }
    return null;
  };
  const seguranca = canal === "Security";

  // No 4740, o Windows põe a máquina de origem em TargetDomainName, apesar do nome.
  const maquina = seguranca && eventoId === 4740 ? campo("TargetDomainName") : campo("WorkstationName", "Workstation");

  // No 4625, SubStatus traz o motivo exato; quando é zero, vale o Status.
  const subStatus = campo("SubStatus");
  const codigo = subStatus && !/^0x0+$/i.test(subStatus) ? subStatus : campo("Status");

  return {
    alvoNome: campo("TargetUserName", "OldTargetUserName", "ObjectDN"),
    alvoSid: campo("TargetSid", "TargetUserSid"),
    autorNome: campo("SubjectUserName"),
    autorSid: campo("SubjectUserSid"),
    maquina: maquina?.replace(/^\\+/, "") || null,
    ip: lerIp(campo("IpAddress")),
    // Zero, em qualquer tamanho, é sucesso.
    codigo: codigo?.toLowerCase().replace(/^0x0+$/, SEM_ERRO) ?? null,
  };
}
