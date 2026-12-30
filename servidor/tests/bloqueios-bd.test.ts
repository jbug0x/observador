import { afterAll, beforeEach, expect, inject, test } from "vitest";
import { criarBd } from "@/db/conexao";
import { receberEventos, receberPulso, receberSinal } from "@/lib/agente";
import { analisarConta } from "@/lib/analise";
import { lerAoVivo, lerFiltro, lerMaisAntigos } from "@/lib/ao-vivo";
import { listarBloqueios } from "@/lib/bloqueios";
import { abrirEvento, listarEventos, tiposDoPapel } from "@/lib/eventos";
import { motivoDaFalha } from "@/lib/explicacoes";
import { contasComFalhas, falhasPorIntervalo } from "@/lib/falhas";
import { criarServidor } from "@/lib/servidores";
import { lerSituacao } from "@/lib/situacao";

const { bd, conexao } = criarBd(inject("urlBancoTeste"));
afterAll(() => conexao.end());

const agora = Date.now();
const ha = (segundos: number) => new Date(agora - segundos * 1000);
const desde = ha(24 * 3600);
let dc1: string, dc2: string;
let registro = 1;
const TODOS = tiposDoPapel("administrador");

beforeEach(async () => {
  await conexao`truncate eventos, medicoes, lacunas, servidores, registros_acesso, sessoes, filtros_salvos, usuarios`;
  dc1 = (await criarServidor(bd, "DC01")).token;
  dc2 = (await criarServidor(bd, "DC02")).token;
});

const pedido = (token: string, corpo: unknown) =>
  new Request("http://teste/", { method: "POST", body: JSON.stringify(corpo), headers: { authorization: `Bearer ${token}` } });

type Dados = Record<string, string>;
async function chega(token: string, id: number, segundos: number, dados: Dados = {}) {
  const evento = {
    canal: "Security",
    provedor: "Microsoft-Windows-Security-Auditing",
    id,
    registro: registro++,
    ocorrido_em: ha(segundos).toISOString(),
    dados: { TargetUserName: "maria.teste", TargetSid: "S-1-5-21-1-2-3-1104", ...dados },
  };
  expect(await (await receberEventos(bd, pedido(token, { eventos: [evento] }))).json()).toMatchObject({ gravados: 1 });
}
const listar = async (filtro = {}) => (await listarBloqueios(bd, { desde, ...filtro })).bloqueios;

test("o mesmo bloqueio em dois servidores vira um, em qualquer ordem de chegada", async () => {
  await chega(dc2, 4740, 598, { TargetDomainName: "PC-021" });
  await chega(dc1, 4740, 600, { TargetDomainName: "" });
  const [b, ...resto] = await listar();
  expect(resto).toEqual([]);
  expect(b).toMatchObject({ conta: "maria.teste", maquina: "PC-021", servidores: ["DC01", "DC02"], inicio: ha(600) });
});

test("contas diferentes no mesmo instante não se misturam", async () => {
  await chega(dc1, 4740, 600);
  await chega(dc1, 4740, 600, { TargetUserName: "jose.teste", TargetSid: "S-1-5-21-1-2-3-1105" });
  expect((await listar()).map((b) => b.conta).sort()).toEqual(["jose.teste", "maria.teste"]);
});

test("desbloqueada e bloqueada de novo em seguida são dois bloqueios", async () => {
  await chega(dc1, 4740, 600);
  await chega(dc1, 4767, 570, { SubjectUserName: "suporte.teste" });
  await chega(dc1, 4740, 540);
  const [novo, antigo] = await listar();
  expect(novo.desbloqueio).toBeNull();
  expect(antigo.desbloqueio).toEqual({ em: ha(570), por: "suporte.teste" });
});

test("fora da janela é outro bloqueio", async () => {
  await chega(dc1, 4740, 600);
  await chega(dc1, 4740, 400);
  expect(await listar()).toHaveLength(2);
});

test("a busca por conta trata curingas como texto", async () => {
  await chega(dc1, 4740, 600);
  expect(await listarEventos(bd, { tipos: TODOS, texto: "MARIA" }, 10)).toHaveLength(1);
  expect(await listarEventos(bd, { tipos: TODOS, texto: "%" }, 10)).toHaveLength(0);
  expect(await listarEventos(bd, { tipos: TODOS, texto: "maria_teste" }, 10)).toHaveLength(0);
});

test("os códigos são explicados conforme o tipo de evento", () => {
  expect(motivoDaFalha(4771, "0x18")).toBe("Senha errada");
  expect(motivoDaFalha(4776, "0xc0000234")).toBe("Conta bloqueada");
  expect(motivoDaFalha(4771, "0x99")).toBe("Código 0x99");
});

const sinal = (canal: object = {}, livre = 50) => ({
  versao: "0.1.0",
  perfil: "basico",
  canais: [
    { canal: "Security", modo: "circular", tamanho_bytes: 100, maximo_bytes: 100, registro_enviado: 1, registro_ultimo: 1, ...canal },
  ],
  saude: {
    cpu_percentual: null,
    memoria_total_bytes: null,
    memoria_livre_bytes: null,
    discos: [{ nome: "C:", total_bytes: 100, livre_bytes: livre }],
    servicos: [
      { nome: "NTDS", estado: "parado" },
      { nome: "Kdc", estado: "desconhecido" }, // sem permissão: não vira aviso
    ],
  },
});
const situacaoDe = async (nome: string, quando = Date.now()) =>
  (await lerSituacao(bd, desde, quando)).find((s) => s.nome === nome)!;

test("a situação separa o que esconde eventos do que só merece atenção", async () => {
  await receberSinal(bd, pedido(dc1, sinal({}, 5)));
  const bem = await situacaoDe("DC01");
  expect(bem.falhasDeColeta).toEqual([]); // log circular cheio é normal
  expect(bem.avisos).toEqual(["Disco C: com menos de 10% livre.", "Serviço NTDS: parado."]);
  expect((await situacaoDe("DC02")).falhasDeColeta).toEqual(["O agente nunca enviou dados."]);
  expect((await situacaoDe("DC01", Date.now() + 6 * 60_000)).falhasDeColeta[0]).toMatch("Sem sinal desde");
});

test("log que não grava mais, sem leitura e lacunas aparecem como falha de coleta", async () => {
  await receberSinal(bd, pedido(dc1, sinal({ modo: "retain" })));
  expect((await situacaoDe("DC01")).falhasDeColeta[0]).toMatch("não grava mais");
  const lacunas = [{ canal: "Security", inicio: ha(900).toISOString(), fim: ha(800).toISOString() }];
  await receberSinal(bd, pedido(dc2, { ...sinal({ erro: "Acesso negado." }), lacunas }));
  const { falhasDeColeta } = await situacaoDe("DC02");
  expect(falhasDeColeta[0]).toMatch("Acesso negado");
  expect(falhasDeColeta[1]).toMatch("perdidos");
});


const ntlm = { TargetSid: "", Status: "0xC000006A" };
const ldap = {
  ...ntlm,
  LogonType: "3",
  LogonProcessName: "Advapi  ",
  ProcessName: "C:\\Windows\\System32\\lsass.exe",
  WorkstationName: "DC01",
};

test("a mesma tentativa gravada como 4776 e 4625 conta uma vez, com os detalhes do 4625", async () => {
  await chega(dc1, 4776, 600, { ...ntlm, Workstation: "NOTE-7" });
  await chega(dc1, 4625, 600, { ...ntlm, WorkstationName: "NOTE-7", IpAddress: "192.0.2.7", LogonType: "3", LogonProcessName: "NtLmSsp " });
  // Sem par: outro servidor, outra conta e fora do instante.
  await chega(dc2, 4776, 600, ntlm);
  await chega(dc1, 4776, 600, { ...ntlm, TargetUserName: "jose.teste" });
  await chega(dc1, 4776, 590, ntlm);
  // No LDAP, o computador informado é o próprio DC: vale o endereço.
  await chega(dc1, 4625, 300, { ...ldap, TargetUserName: "sistema.teste", IpAddress: "192.0.2.50" });

  const log = await listarEventos(bd, { tipos: TODOS }, 10);
  expect(log).toHaveLength(5);
  expect(log[0]).toMatchObject({ quem: "sistema.teste", titulo: "Senha errada", detalhe: "de 192.0.2.50 · LDAP (sistema ligado ao AD)", servidor: "DC01" });
  expect(log.map((e) => e.detalhe)).toContain("de NOTE-7 (192.0.2.7) · NTLM, pela rede");

  const filtro = { desde, ate: new Date(agora) };
  const porHora = await falhasPorIntervalo(bd, filtro, "hour");
  expect(porHora).toHaveLength(25); // a primeira e a última hora entram incompletas
  expect(porHora.reduce((soma, h) => soma + h.total, 0)).toBe(5);
  expect((await falhasPorIntervalo(bd, filtro, "day")).reduce((soma, d) => soma + d.total, 0)).toBe(5);
  expect((await contasComFalhas(bd, filtro, 10))[0]).toMatchObject({ conta: "maria.teste", total: 3, onde: "DC01, DC02" });
});

test("a falha que um DC repassa ao outro aparece uma vez, com o computador verdadeiro", async () => {
  const kerberos = (ip: string, conta = "maria.teste") => ({ TargetUserName: conta, IpAddress: `::ffff:${ip}`, Status: "0x18" });
  const conectar = (token: string, de: string) => {
    const req = pedido(token, sinal());
    req.headers.set("x-forwarded-for", de);
    return receberSinal(bd, req);
  };
  await chega(dc1, 4771, 600, kerberos("192.0.2.12"));
  await chega(dc2, 4771, 600.1, kerberos("192.0.2.21"));
  const filtro = { desde, ate: new Date(agora) };
  const total = async (f = {}) => (await falhasPorIntervalo(bd, { ...filtro, ...f }, "day")).reduce((soma, d) => soma + d.total, 0);
  expect(await total()).toBe(2); // sem saber o endereço dos servidores, nada é escondido

  await conectar(dc1, "192.0.2.11");
  await conectar(dc2, "198.51.100.9, ::ffff:192.0.2.12");
  // Continuam aparecendo: sem original, de outra conta, fora do instante e feita no próprio DC.
  await chega(dc1, 4771, 500, kerberos("192.0.2.12"));
  await chega(dc2, 4771, 497, kerberos("192.0.2.21"));
  await chega(dc1, 4771, 400, kerberos("192.0.2.12"));
  await chega(dc2, 4771, 400, kerberos("192.0.2.21", "jose.teste"));
  await chega(dc2, 4771, 300, kerberos("192.0.2.12"));
  expect(await total()).toBe(6);
  const log = await listarEventos(bd, { tipos: TODOS }, 10);
  expect(log).toHaveLength(6);
  expect(log.at(-1)).toMatchObject({ detalhe: "de 192.0.2.21 · Kerberos", servidor: "DC02" });
  const idDoDc1 = Number(log.find((e) => e.servidor === "DC01")!.chave.split("-")[0]);
  expect(await total({ servidorId: idDoDc1 })).toBe(2);
  expect(await listarEventos(bd, { tipos: TODOS, servidorId: idDoDc1 }, 10)).toHaveLength(2);

  // O original em NTLM, que o outro DC grava como 4625, também vale.
  await chega(dc1, 4771, 200, kerberos("192.0.2.12"));
  await chega(dc2, 4625, 200, { ...ntlm, WorkstationName: "NOTE-7", IpAddress: "192.0.2.7", LogonType: "3", LogonProcessName: "NtLmSsp " });
  expect(await total()).toBe(7);
  expect((await contasComFalhas(bd, filtro, 10))[0]).toMatchObject({ conta: "maria.teste", total: 6 });
});

test("o login que deu certo aparece no log e na análise, sem contar como falha", async () => {
  const kerberos = (status: string) => ({ IpAddress: "::ffff:192.0.2.21", Status: status });
  await chega(dc1, 4771, 600, kerberos("0x18"));
  await chega(dc1, 4768, 500, kerberos("0x0"));
  // O LDAP grava em dobro também quando dá certo. A falha vizinha não se mistura com ele.
  await chega(dc1, 4776, 300, { ...ntlm, Status: "0x00000000" });
  await chega(dc1, 4624, 300, { ...ldap, Status: "", IpAddress: "192.0.2.50" });
  await chega(dc1, 4776, 299.9, ntlm);

  const ver = (tipos = TODOS) => listarEventos(bd, { tipos }, 10);
  expect(await ver()).toHaveLength(4);
  expect((await ver(["falhas"])).map((e) => e.titulo)).toEqual(["Senha errada", "Senha errada"]);
  const [porLdap, porKerberos, ...resto] = await ver(["logins"]);
  expect(resto).toEqual([]);
  expect(porLdap).toMatchObject({ titulo: "Entrou", tom: "ok", detalhe: "de 192.0.2.50 · LDAP (sistema ligado ao AD)", conta: "maria.teste" });
  expect(porKerberos).toMatchObject({ titulo: "Entrou", detalhe: "de 192.0.2.21 · Kerberos" });
  expect(await ver(["alteracoes"])).toEqual([]);

  const filtro = { desde, ate: new Date(agora) };
  expect((await contasComFalhas(bd, filtro, 10))[0]).toMatchObject({ total: 2 });
  const analise = (await analisarConta(bd, "tecnico", "maria.teste", "24h"))!;
  expect(analise).toMatchObject({ total: 2, ultimoLogin: { em: ha(300).getTime(), origem: "192.0.2.50" } });
  expect(analise.eventos).toHaveLength(4);
  expect((await lerAoVivo(bd, "consulta", lerFiltro({ tipo: "logins" }), { so: "log" })).eventos).toEqual([]);
});

test("o log filtra por servidor, tipo e texto, e continua do ponto em que parou", async () => {
  for (const segundos of [500, 400, 300]) await chega(dc1, 4771, segundos, { IpAddress: "192.0.2.21", Status: "0x18" });
  await chega(dc2, 4740, 200, { TargetDomainName: "PC-021" });
  const ver = (filtro: object, limite = 10) => listarEventos(bd, { tipos: TODOS, ...filtro }, limite);
  const [bloqueio, ...falhas] = await ver({});
  expect(bloqueio).toMatchObject({ titulo: "Conta bloqueada", tom: "falha", detalhe: "a partir de PC-021", servidor: "DC02" });
  expect(await ver({ tipos: ["bloqueios"] })).toEqual([bloqueio]);
  expect(await ver({ servidorId: Number(bloqueio.chave.split("-")[0]) })).toEqual([bloqueio]);
  expect(await ver({ texto: "192.0.2.21" })).toHaveLength(3);
  expect(await ver({ texto: "PC-021" })).toEqual([bloqueio]);
  expect(await ver({ texto: "%" })).toHaveLength(0);
  expect((await ver({ antes: falhas[0].em }, 2)).map((e) => e.chave)).toEqual([falhas[0].chave, falhas[1].chave]);
  expect(await lerMaisAntigos(bd, "administrador", lerFiltro({ tipo: "falhas" }), bloqueio.em)).toHaveLength(3);
});

test("cada papel só recebe o que pode ver", async () => {
  await chega(dc1, 4771, 300, { Status: "0x18" });
  await chega(dc1, 4728, 200, { TargetUserName: "Grupo Teste", MemberName: "CN=Silva\\, Maria,OU=Teste,DC=exemplo", SubjectUserName: "suporte.teste" });
  const doGrupo = (await listarEventos(bd, { tipos: TODOS }, 10))[0];
  expect(doGrupo).toMatchObject({ titulo: "Entrou em um grupo", quem: "Silva, Maria", detalhe: "grupo Grupo Teste · por suporte.teste" });

  // Alterações são da auditoria: o Técnico não vê na lista nem abrindo direto pela chave.
  expect(await listarEventos(bd, { tipos: tiposDoPapel("tecnico") }, 10)).toHaveLength(1);
  expect(await abrirEvento(bd, doGrupo.chave, tiposDoPapel("tecnico"))).toBeNull();
  expect((await abrirEvento(bd, doGrupo.chave, TODOS))?.originais).toContainEqual(["TargetUserName", "Grupo Teste"]);
  expect((await lerAoVivo(bd, "tecnico", lerFiltro({ tipo: "alteracoes" }))).eventos).toEqual([]);
  for (const chave of ["", "1-1-1", "1-x-1-1", "1-s-1-99999999999999"]) expect(await abrirEvento(bd, chave, TODOS)).toBeNull();

  const consulta = await lerAoVivo(bd, "consulta", lerFiltro({}));
  expect(consulta).toMatchObject({ servidores: [], eventos: [], resumo: { falhas: 1, contas: [], ultimos: [] } });
  expect(JSON.stringify(consulta)).not.toMatch(/maria|DC01/i);
});

test("o pulso aparece ao vivo sem ir para o banco, e a lista só volta quando muda", async () => {
  const corpo = { cpu_percentual: 42, memoria_total_bytes: 1000, memoria_livre_bytes: 250 };
  expect((await receberPulso(bd, pedido(dc1, corpo))).status).toBe(200);
  expect((await receberPulso(bd, pedido(dc1, { ...corpo, cpu_percentual: 500 }))).status).toBe(400);
  expect((await receberPulso(bd, pedido("obs_invalido", corpo))).status).toBe(401);
  await chega(dc1, 4740, 60);
  await new Promise((r) => setTimeout(r, 2_100)); // a situação fica guardada por 2 segundos
  const filtro = lerFiltro({});
  const primeira = await lerAoVivo(bd, "tecnico", filtro, { so: "log" });
  expect(primeira.servidores.find((s) => s.nome === "DC01")).toMatchObject({ aoVivo: true, cpu: [42], memoria: [75] });
  expect(primeira.resumo).toBeNull();
  expect((await lerAoVivo(bd, "tecnico", filtro, { so: "log", marca: primeira.marca })).eventos).toBeNull();
  await chega(dc1, 4767, 30);
  expect((await lerAoVivo(bd, "tecnico", filtro, { so: "log", marca: primeira.marca })).eventos).toHaveLength(2);
});

test("a análise junta as falhas da conta, as vizinhas da origem e respeita o papel", async () => {
  for (const segundos of [900, 600, 300]) {
    await chega(dc1, 4776, segundos, ntlm);
    await chega(dc1, 4625, segundos, { ...ldap, IpAddress: "192.0.2.50" });
  }
  await chega(dc1, 4625, 200, { ...ldap, TargetUserName: "jose.teste", IpAddress: "192.0.2.50" });
  await chega(dc1, 4625, 100, { ...ldap, TargetUserName: "maria.teste2", IpAddress: "192.0.2.60" });
  await chega(dc1, 4724, 1000, { SubjectUserName: "suporte.teste" });
  await chega(dc1, 4740, 250, { TargetDomainName: "PC-021" });

  const analise = (await analisarConta(bd, "administrador", "MARIA.teste", "24h"))!;
  expect(analise).toMatchObject({ conta: "maria.teste", total: 3, outras: { origem: "192.0.2.50", contas: [{ conta: "jose.teste", total: 1 }] } });
  expect(analise.grupos).toHaveLength(1);
  expect(analise.grupos[0]).toMatchObject({ motivo: "Senha errada", codigo: "0xc000006a", origem: "192.0.2.50", servidor: "DC01", total: 3 });
  expect(analise.eventos.map((e) => e.titulo)).toEqual(["Conta bloqueada", "Senha errada", "Senha errada", "Senha errada", "Senha redefinida"]);
  expect(analise.leitura!.sinais.join(" ")).toMatch(/senha da conta foi trocada/);

  // O Técnico não vê alterações, nem de forma indireta.
  const doTecnico = (await analisarConta(bd, "tecnico", "maria.teste", "24h"))!;
  expect(doTecnico.eventos).toHaveLength(4);
  expect(JSON.stringify(doTecnico)).not.toMatch(/trocada em|redefinida/);
  expect(await analisarConta(bd, "consulta", "maria.teste", "24h")).toBeNull();
  expect(await analisarConta(bd, "tecnico", "ninguem' or 1=1", "7d")).toMatchObject({ total: 0, leitura: null, eventos: [], outras: { contas: [] } });
});
