// Enche o banco local com dois controladores de domínio, um servidor de impressão, um de arquivos e eventos inventados, pelo mesmo caminho do agente.
import { receberEventos, receberSinal } from "../src/lib/agente";
import { criarServidor } from "../src/lib/servidores";
import { abrirBd } from "./bd";

const host = new URL(process.env.DATABASE_URL ?? "postgres://indefinido").hostname;
if (!["127.0.0.1", "localhost"].includes(host)) {
  console.error("Só roda em um banco local, de desenvolvimento.");
  process.exit(1);
}

const { bd, conexao } = abrirBd();
const MINUTO = 60_000;
const agora = Date.now();
const sufixo = agora.toString(36).slice(-4);
const [dc1, dc2, imp, arq] = await Promise.all(["DC01", "DC02", "IMP01", "ARQ01"].map((nome) => criarServidor(bd, `${nome}-${sufixo}`)));

const enviar = async (receber: typeof receberEventos, token: string, corpo: unknown) => {
  const r = await receber(
    bd,
    new Request("http://local/", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(corpo) }),
  );
  if (!r.ok) throw new Error(await r.text());
};

let registro = 1000;
const evento = (id: number, minutosAtras: number, dados: Record<string, string>) => ({
  canal: "Security",
  provedor: "Microsoft-Windows-Security-Auditing",
  id,
  registro: registro++,
  ocorrido_em: new Date(agora - minutosAtras * MINUTO).toISOString(),
  dados,
});
const conta = (nome: string, rid: number) => ({ TargetUserName: nome, TargetSid: `S-1-5-21-1-2-3-${rid}` });
const maria = conta("maria.teste", 1104);
const jose = conta("jose.teste", 1105);

const doDc1 = [
  ...[34, 33, 32, 31].map((m) => evento(4771, m, { ...maria, IpAddress: "::ffff:192.0.2.21", Status: "0x18" })),
  evento(4740, 30, { ...maria, TargetDomainName: "PC-021", SubjectUserName: "DC01$" }),
  evento(4771, 29.5, { ...maria, IpAddress: "::ffff:192.0.2.21", Status: "0x12" }),
  evento(4767, 12, { ...maria, SubjectUserName: "suporte.teste" }),
  evento(4768, 11, { ...maria, IpAddress: "::ffff:192.0.2.21", Status: "0x0" }),
  evento(4768, 9, { ...jose, IpAddress: "::ffff:192.0.2.33", Status: "0x0" }),
  // Sem computador de origem.
  evento(4740, 60 * 26, { ...jose, TargetDomainName: "", SubjectUserName: "DC01$" }),
];
// Um sistema ligado ao AD por LDAP, com a senha antiga. O Windows grava cada tentativa duas vezes.
const ldap = [8, 23, 38, 53, 68].flatMap((m) => [
  evento(4776, m, { TargetUserName: "sistema.teste", Workstation: "DC02", Status: "0xC000006A" }),
  evento(4625, m, {
    TargetUserName: "sistema.teste",
    WorkstationName: "DC02",
    IpAddress: "192.0.2.50",
    IpPort: "50112",
    LogonType: "3",
    LogonProcessName: "Advapi  ",
    ProcessName: "C:\\Windows\\System32\\lsass.exe",
    Status: "0xC000006D",
    SubStatus: "0xC000006A",
  }),
]);
const doDc2 = [
  ...ldap,
  evento(4740, 29.98, { ...maria, TargetDomainName: "PC-021", SubjectUserName: "DC02$" }),
  ...[3, 2, 1].map((m) =>
    evento(4776, 60 * 26 + m, { TargetUserName: "jose.teste", Workstation: "NOTE-007", Status: "0xC000006A" }),
  ),
];
await enviar(receberEventos, dc1.token, { eventos: doDc1 });
await enviar(receberEventos, dc2.token, { eventos: doDc2 });

const GB = 1024 ** 3;
const sinal = (extra: object, disco: number) => ({
  versao: "0.1.0",
  perfil: "controlador-de-dominio",
  canais: [
    { canal: "Security", modo: "circular", tamanho_bytes: 0.6 * GB, maximo_bytes: GB, registro_enviado: 1, registro_ultimo: 1, ...extra },
  ],
  saude: {
    cpu_percentual: 14,
    memoria_total_bytes: 8 * GB,
    memoria_livre_bytes: 3 * GB,
    discos: [{ nome: "C:", total_bytes: 100 * GB, livre_bytes: disco * GB }],
    servicos: [{ nome: "NTDS", estado: "em_execucao" }],
  },
});
await enviar(receberSinal, dc1.token, sinal({ modo: "retain", tamanho_bytes: GB }, 40));
await enviar(receberSinal, dc2.token, sinal({}, 6));

const outro = (canal: string, provedor: string, id: number, minutosAtras: number, dados: Record<string, string>) => ({
  ...evento(id, minutosAtras, dados),
  canal,
  provedor,
});
const impressao = (id: number, minutosAtras: number, dados: Record<string, string>) =>
  outro("Microsoft-Windows-PrintService/Admin", "Microsoft-Windows-PrintService", id, minutosAtras, dados);
await enviar(receberEventos, imp.token, {
  eventos: [
    ...[5, 7, 40].map((m) => impressao(372, m, { param2: "maria.teste", param3: "RH-01", param9: "\\\\PC-021", param10: "5" })),
    impressao(320, 90, { param1: "Financeiro", param2: "IP_192.0.2.80" }),
    outro("System", "Service Control Manager", 7034, 45, { param1: "Spooler de Impressão", param2: "1" }),
  ],
});
await enviar(receberEventos, arq.token, {
  eventos: [
    outro("System", "disk", 153, 200, { "1": "\\Device\\Harddisk1\\DR1" }),
    outro("System", "Ntfs", 55, 190, { DriveName: "D:" }),
  ],
});
const comFuncao = (perfil: string, discos: [string, number, number][], servicos: string[]) => {
  const base = sinal({}, 40);
  return {
    ...base,
    perfil,
    saude: {
      ...base.saude,
      discos: discos.map(([nome, total, livre]) => ({ nome, total_bytes: total * GB, livre_bytes: livre * GB })),
      servicos: servicos.map((nome) => ({ nome, estado: "em_execucao" })),
    },
  };
};
await enviar(receberSinal, imp.token, comFuncao("impressao", [["C:", 100, 60]], ["Spooler", "LanmanServer"]));
await enviar(receberSinal, arq.token, comFuncao("arquivos", [["C:", 100, 60], ["D:", 2000, 90], ["E:", 4000, 2600]], ["LanmanServer"]));
await conexao.end();
console.log(`Servidores ${[dc1, dc2, imp, arq].map((s) => s.nome).join(", ")} criados com eventos fictícios.`);
