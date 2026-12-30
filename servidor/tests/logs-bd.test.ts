import { afterAll, beforeEach, expect, inject, test } from "vitest";
import { criarBd } from "@/db/conexao";
import { usuarios } from "@/db/schema";
import { receberEventos } from "@/lib/agente";
import { descreverFiltro, escreverFiltro, lerFiltroDoLog, paraConsulta } from "@/lib/busca";
import { lerLocal } from "@/lib/datas";
import { contarEventos, listarEventos, tiposDoPapel } from "@/lib/eventos";
import { celula, gerarCsv } from "@/lib/exportar";
import { apagarFiltro, listarFiltros, salvarFiltro } from "@/lib/filtros-salvos";
import { criarServidor } from "@/lib/servidores";

const { bd, conexao } = criarBd(inject("urlBancoTeste"));
afterAll(() => conexao.end());

const TODOS = tiposDoPapel("administrador");
const agora = Date.now();
let token: string;
let registro = 1;

beforeEach(async () => {
  await conexao`truncate eventos, medicoes, lacunas, servidores, registros_acesso, sessoes, filtros_salvos, usuarios`;
  token = (await criarServidor(bd, "DC01")).token;
});

type Dados = Record<string, string>;
const evento = (id: number, segundos: number, dados: Dados = {}) => ({
  canal: "Security",
  provedor: "Microsoft-Windows-Security-Auditing",
  id,
  registro: registro++,
  ocorrido_em: new Date(agora - segundos * 1000).toISOString(),
  dados: { TargetUserName: "maria.teste", ...dados },
});
async function chegam(...eventos: ReturnType<typeof evento>[]) {
  const r = await receberEventos(bd, new Request("http://teste/", { method: "POST", body: JSON.stringify({ eventos }), headers: { authorization: `Bearer ${token}` } }));
  expect(await r.json()).toMatchObject({ gravados: eventos.length });
}
const ler = (texto: string) => lerFiltroDoLog(new URLSearchParams(texto));
const buscar = (texto: string, permitidos = TODOS) => listarEventos(bd, paraConsulta(ler(texto), permitidos), 100);
async function csv(texto = "", maximo?: number, porLote?: number) {
  let tudo = "";
  for await (const parte of gerarCsv(bd, paraConsulta(ler(texto), TODOS), maximo, porLote)) tudo += parte;
  return tudo.trimEnd().split("\r\n");
}

const PAR_LDAP = (segundos: number) => [
  evento(4776, segundos, { Status: "0xC000006A", Workstation: "DC01" }),
  evento(4625, segundos, { SubStatus: "0xC000006A", WorkstationName: "DC01", IpAddress: "192.0.2.50", LogonProcessName: "Advapi", ProcessName: "C:\\Windows\\System32\\lsass.exe" }),
];

test("o filtro vai e volta pelo endereço, e o que não vale é ignorado", () => {
  const texto = "periodo=escolher&de=2026-01-15T08%3A30&ate=2026-01-15T09%3A00&tipo=falhas&tipo=logins&servidor=3&conta=maria&origem=192.0.2.1&motivo=Senha+errada&via=ldap&evento=4625";
  expect(escreverFiltro(ler(texto))).toBe(texto);
  expect(escreverFiltro(ler("periodo=1ano&tipo=x&servidor=-1&via=toString&motivo=x&evento=99999&de=2026-01-15T08:30"))).toBe("periodo=24h");
  expect(escreverFiltro(ler("periodo=escolher&de=2026-99-99T00:00"))).toBe("periodo=24h");
  expect(lerLocal("2026-01-15T08:30")).toEqual(new Date("2026-01-15T11:30:00Z")); // horário de São Paulo
  expect(descreverFiltro(ler(texto), "DC01")).toMatchObject({ período: "de 15/01/2026, 08:30:00 até 15/01/2026, 09:00:00", tipos: "falhas de login e logins certos", servidor: "DC01" });
});

test("cada filtro encontra só o que pede", async () => {
  await chegam(
    evento(4771, 100, { Status: "0x18", IpAddress: "::ffff:192.0.2.21" }),
    evento(4771, 90, { Status: "0x12", IpAddress: "::ffff:192.0.2.21", TargetUserName: "jose.teste" }),
    evento(4768, 80, { Status: "0x0", IpAddress: "::ffff:192.0.2.21" }),
    ...PAR_LDAP(70),
    evento(4776, 60, { Status: "0xC0000234", Workstation: "NOTE-7" }),
    evento(4728, 50, { TargetUserName: "Grupo Teste", MemberName: "CN=Maria Teste,DC=exemplo", SubjectUserName: "suporte.teste" }),
    evento(4771, 3 * 86_400, { Status: "0x18", IpAddress: "::ffff:192.0.2.21" }),
  );
  const total = async (texto: string) => {
    const lista = await buscar(texto);
    expect(await contarEventos(bd, paraConsulta(ler(texto), TODOS), 1000)).toBe(lista.length);
    return lista.length;
  };
  expect(await total("")).toBe(6);
  expect(await total("periodo=7d")).toBe(7);
  expect(await total("tipo=falhas")).toBe(4);
  expect(await total("tipo=falhas&tipo=logins")).toBe(5);
  expect(await total("conta=JOSE")).toBe(1);
  expect(await total("conta=suporte")).toBe(1);
  expect(await total("conta=%25")).toBe(0);
  expect(await total("motivo=Senha+errada")).toBe(2);
  expect(await total("motivo=Conta+bloqueada")).toBe(1);
  expect(await total("evento=4728")).toBe(1);
  expect(await total("servidor=999999")).toBe(0);
  // O LDAP grava também um 4776: ele não pode aparecer como NTLM nem com o nome do próprio DC.
  expect((await buscar("via=ldap")).map((e) => e.detalhe)).toEqual(["de 192.0.2.50 · LDAP (sistema ligado ao AD)"]);
  expect((await buscar("via=ntlm")).map((e) => e.detalhe)).toEqual(["de NOTE-7 · NTLM"]);
  expect(await total("via=kerberos")).toBe(3);
  expect(await total("origem=note")).toBe(1);
  expect(await total("origem=DC01")).toBe(0);
  expect(await total("origem=192.0.2.50")).toBe(1);

  // O Técnico não vê alterações nem pedindo só elas.
  expect(await buscar("tipo=alteracoes", tiposDoPapel("tecnico"))).toEqual([]);
  expect(await buscar("", tiposDoPapel("tecnico"))).toHaveLength(5);
  expect(await buscar("", tiposDoPapel("consulta"))).toEqual([]);
});

test("as datas escolhidas incluem o último minuto inteiro", async () => {
  const minuto = Math.floor((agora - 3_600_000) / 60_000) * 60_000;
  const em = (ms: number) => (agora - ms) / 1000;
  await chegam(evento(4740, em(minuto - 1)), evento(4740, em(minuto)), evento(4740, em(minuto + 59_000)), evento(4740, em(minuto + 60_000)));
  const local = new Date(minuto - 3 * 3_600_000).toISOString().slice(0, 16);
  expect(await buscar(`periodo=escolher&de=${local}&ate=${local}`)).toHaveLength(2);
  expect(await buscar(`periodo=escolher&de=${local}`)).toHaveLength(3);
});

test("a planilha traz tudo uma vez, em lotes, e não executa fórmulas", async () => {
  await chegam(...Array.from({ length: 9 }, (_, i) => PAR_LDAP(100 + i * 2)).flat(), evento(4740, 50, { TargetUserName: '=cmd|"x"', TargetDomainName: "PC-021" }));
  const inteira = await csv();
  expect(inteira).toHaveLength(11);
  expect(inteira[0]).toMatch(/^\uFEFF"Data e hora";"Servidor"/);
  expect(inteira[1]).toContain(`"Bloqueios";"'=cmd|""x""";"Conta bloqueada"`);
  expect(inteira[2]).toMatch(/"DC01";"Falhas de login";"maria.teste";"Senha errada";"";"192.0.2.50";"LDAP \(sistema ligado ao AD\)";"0xc000006a";"4625"/);
  // Em lotes pequenos, o resultado é o mesmo: nem falta, nem repete.
  expect(await csv("", undefined, 4)).toEqual(inteira);
  const cortada = await csv("", 5, 4);
  expect(cortada.slice(0, 6)).toEqual(inteira.slice(0, 6));
  expect(cortada).toHaveLength(7);
  expect(cortada[6]).toMatch(/limite de 5 eventos/);
  for (const perigosa of ["=1", "+1", "-1", "@a", " =1", "\t=1"]) expect(celula(perigosa)).toMatch(/^"'/);
  expect(celula("maria.teste")).toBe('"maria.teste"');
});

test("cada pessoa salva, troca e apaga só os próprios filtros", async () => {
  const [ana, bia] = await bd
    .insert(usuarios)
    .values(["ana.teste", "bia.teste"].map((login) => ({ login, nome: login, senhaHash: "x", papel: "tecnico" as const })))
    .returning({ id: usuarios.id });
  await salvarFiltro(bd, ana.id, "  Falhas   da semana ", "periodo=7d&tipo=falhas&lixo=1");
  expect(await listarFiltros(bd, ana.id)).toMatchObject([{ nome: "Falhas da semana", consulta: "periodo=7d&tipo=falhas" }]);
  await salvarFiltro(bd, ana.id, "Falhas da semana", "periodo=30d");
  const [salvo, ...resto] = await listarFiltros(bd, ana.id);
  expect(resto).toEqual([]);
  expect(salvo.consulta).toBe("periodo=30d");
  expect(await listarFiltros(bd, bia.id)).toEqual([]);
  await apagarFiltro(bd, bia.id, salvo.id);
  expect(await listarFiltros(bd, ana.id)).toHaveLength(1);
  await apagarFiltro(bd, ana.id, salvo.id);
  expect(await listarFiltros(bd, ana.id)).toEqual([]);
  await expect(salvarFiltro(bd, ana.id, "  ", "")).rejects.toThrow("Dê um nome");
});
