import { afterAll, beforeEach, expect, inject, test } from "vitest";
import { criarBd } from "@/db/conexao";
import { registrosAcesso, usuarios } from "@/db/schema";
import { receberEventos, receberSinal } from "@/lib/agente";
import { abrirBloqueio, falhasDoBloqueio, listarBloqueios, origensProvaveis, falhasPorIntervalo } from "@/lib/bloqueios";
import { motivoDaFalha } from "@/lib/explicacoes";
import { registrarConsulta } from "@/lib/registros";
import { criarServidor } from "@/lib/servidores";
import { lerSituacao } from "@/lib/situacao";

const { bd, conexao } = criarBd(inject("urlBancoTeste"));
afterAll(() => conexao.end());

const agora = Date.now();
const ha = (segundos: number) => new Date(agora - segundos * 1000);
const desde = ha(24 * 3600);
let dc1: string, dc2: string;
let registro = 1;

beforeEach(async () => {
  await conexao`truncate eventos, medicoes, lacunas, servidores, registros_acesso, sessoes, usuarios`;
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
  // Qualquer um dos eventos leva ao mesmo bloqueio.
  for (const e of b.eventos) {
    const aberto = await abrirBloqueio(bd, `${e.servidorId}-${e.registro}-${e.ocorridoEm.getTime()}`);
    expect(aberto?.chave).toBe(b.chave);
  }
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
  expect(await listar({ conta: "MARIA" })).toHaveLength(1);
  expect(await listar({ conta: "%" })).toHaveLength(0);
  expect(await listar({ conta: "maria_teste" })).toHaveLength(0);
});

test("junta falhas por SID e por nome, só do período, e aponta a origem", async () => {
  await chega(dc1, 4771, 660, { IpAddress: "::ffff:192.0.2.21", Status: "0x18" });
  await chega(dc2, 4776, 650, { TargetUserName: "MARIA.teste", TargetSid: "", Workstation: "NOTE-7", Status: "0xC000006A" });
  await chega(dc2, 4776, 640, { TargetUserName: "maria.teste", TargetSid: "", Workstation: "NOTE-7", Status: "0xC000006A" });
  await chega(dc1, 4771, 600 + 31 * 60, { Status: "0x18" });
  await chega(dc1, 4771, 650, { TargetUserName: "outra.teste", TargetSid: "S-1-5-21-1-2-3-9", Status: "0x18" });
  await chega(dc1, 4740, 600, { TargetDomainName: "" });
  const [b] = await listar();
  const falhas = await falhasDoBloqueio(bd, b);
  expect(falhas).toHaveLength(3);
  expect(origensProvaveis(falhas)).toEqual([
    { origem: "NOTE-7", vezes: 2 },
    { origem: "192.0.2.21", vezes: 1 },
  ]);
  const porHora = await falhasPorIntervalo(bd, desde, new Date(agora), "hour");
  expect(porHora.reduce((soma, h) => soma + h.total, 0)).toBe(5);
  expect(porHora).toHaveLength(25); // a primeira e a última hora entram incompletas
  expect(porHora[1].inicio.getTime() - porHora[0].inicio.getTime()).toBe(3600_000);
  expect((await falhasPorIntervalo(bd, desde, new Date(agora), "day")).reduce((soma, d) => soma + d.total, 0)).toBe(5);
});

test("chave inválida ou de outro tipo de evento não abre nada", async () => {
  await chega(dc1, 4767, 600);
  for (const chave of ["", "abc", "1-1", "1-1-1", "999999999999-1-1", "1-1-99999999999999", `1-${registro - 1}-${ha(600).getTime()}`]) {
    expect(await abrirBloqueio(bd, chave)).toBeNull();
  }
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

test("recarregar a mesma consulta não repete o registro", async () => {
  const [u] = await bd
    .insert(usuarios)
    .values({ login: "t", nome: "T", papel: "tecnico", senhaHash: "x" })
    .returning({ usuarioId: usuarios.id });
  const autor = { ...u, ip: null };
  await registrarConsulta(bd, autor, "bloqueios_consultados", { periodo: "a", conta: "b" });
  await registrarConsulta(bd, autor, "bloqueios_consultados", { conta: "b", periodo: "a" });
  await registrarConsulta(bd, autor, "bloqueios_consultados", { periodo: "a" });
  expect(await bd.$count(registrosAcesso)).toBe(2);
});
