// Tira dos campos originais do Windows o que as telas usam para buscar e agrupar.

export type DadosDoEvento = Record<string, string>;

export const SEM_ERRO = "0x0";

const VAZIOS = new Set(["", "-", "S-1-0-0", "::", "0.0.0.0"]);

/** Um IPv4 pode vir escrito como IPv6 (::ffff:192.0.2.1). Aqui fica sempre igual, para comparar. */
export const lerIp = (valor: string | null | undefined) => valor?.trim().replace(/^::ffff:/i, "").slice(0, 64) || null;

export const CANAL_DE_IMPRESSAO = "Microsoft-Windows-PrintService/Admin";

// Posição da impressora, do dono do documento e do computador dele em cada evento de impressão.
const IMPRESSAO: Record<number, { impressora: number; dono?: number; maquina?: number }> = {
  314: { impressora: 4, dono: 3 },
  315: { impressora: 2 },
  319: { impressora: 1 },
  320: { impressora: 1 },
  361: { impressora: 1 },
  367: { impressora: 1 },
  372: { impressora: 3, dono: 2, maquina: 9 },
};

/** O nome do campo muda conforme a versão do Windows: param1, Param1 ou só a posição. */
export const parametro = (dados: DadosDoEvento, n: number | undefined) =>
  n === undefined ? null : (dados[`param${n}`] ?? dados[`Param${n}`] ?? dados[n])?.trim() || null;

export function normalizar(canal: string, eventoId: number, dados: DadosDoEvento) {
  const campo = (...nomes: string[]) => {
    for (const nome of nomes) {
      const valor = dados[nome]?.trim();
      if (valor && !VAZIOS.has(valor)) return valor;
    }
    return null;
  };
  if (canal === CANAL_DE_IMPRESSAO) {
    const onde = IMPRESSAO[eventoId];
    return {
      alvoNome: onde ? parametro(dados, onde.impressora) : campo("DriverName", "PluginDllName"),
      alvoSid: null,
      autorNome: parametro(dados, onde?.dono),
      autorSid: null,
      maquina: parametro(dados, onde?.maquina)?.replace(/^\\+/, "") || null,
      ip: null,
      codigo: null,
    };
  }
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
