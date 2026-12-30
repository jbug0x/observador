import { afterAll, beforeEach, expect, inject, test } from "vitest";
import { criarBd } from "@/db/conexao";
import { receberEventos } from "@/lib/agente";
import { listarEventos } from "@/lib/eventos";
import { errosDeDisco, impressorasComFalha } from "@/lib/foco";
import { criarServidor } from "@/lib/servidores";

const { bd, conexao } = criarBd(inject("urlBancoTeste"));
afterAll(() => conexao.end());

const desde = new Date(Date.now() - 3600_000);
let servidor: { id: number; token: string };
let registro = 1;

beforeEach(async () => {
  await conexao`truncate eventos, medicoes, lacunas, servidores`;
  servidor = await criarServidor(bd, "IMP01");
});

async function chega(canal: string, provedor: string, id: number, dados: Record<string, string>) {
  const evento = { canal, provedor, id, registro: registro++, ocorrido_em: new Date(Date.now() - 60_000).toISOString(), dados };
  const r = await receberEventos(
    bd,
    new Request("http://teste/", { method: "POST", body: JSON.stringify({ eventos: [evento] }), headers: { authorization: `Bearer ${servidor.token}` } }),
  );
  expect(await r.json()).toMatchObject({ gravados: 1 });
}
const impressao = (id: number, dados: Record<string, string>) =>
  chega("Microsoft-Windows-PrintService/Admin", "Microsoft-Windows-PrintService", id, dados);

test("soma as falhas por impressora, com os nomes de campo de cada versão do Windows", async () => {
  await impressao(372, { param2: "maria.teste", param3: "RH-01", param9: "\\\\PC-021", param10: "5" });
  await impressao(372, { Param2: "jose.teste", Param3: "RH-01" });
  await impressao(320, { "1": "Financeiro" });
  await impressao(808, { PluginDllName: "ruim.dll" }); // não é de uma impressora
  const r = await impressorasComFalha(bd, servidor.id, desde);
  expect(r).toMatchObject({
    total: 3,
    outras: 0,
    impressoras: [
      { nome: "RH-01", total: 2 },
      { nome: "Financeiro", total: 1 },
    ],
  });
  expect((await impressorasComFalha(bd, servidor.id + 1, desde)).total).toBe(0);
});

test("explica a falha de impressão no log e a encontra pelo nome da impressora", async () => {
  await impressao(372, { param2: "maria.teste", param3: "RH-01", param9: "\\\\PC-021", param10: "5" });
  const [e] = await listarEventos(bd, { tipos: ["sistema"], texto: "rh-01" }, 10);
  expect(e).toMatchObject({
    titulo: "Documento não impresso",
    quem: "RH-01",
    detalhe: "de maria.teste · a partir de PC-021 · código 5",
    tom: "alerta",
    conta: null,
  });
});

test("conta só os erros de disco do canal System", async () => {
  await chega("System", "disk", 7, { "1": "\\Device\\Harddisk0\\DR0" });
  await chega("System", "Ntfs", 55, { DriveName: "D:" });
  await chega("System", "Service Control Manager", 7034, { param1: "Servidor" });
  await chega("Application", "Outro", 7, {});
  expect((await errosDeDisco(bd, servidor.id, desde)).total).toBe(2);
  const titulos = (await listarEventos(bd, { tipos: ["sistema"] }, 10)).map((e) => [e.titulo, e.quem]);
  expect(titulos).toContainEqual(["Sistema de arquivos corrompido", "D:"]);
  expect(titulos).toContainEqual(["Serviço parou de repente", "Servidor"]);
});
