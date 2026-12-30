import { afterAll, beforeEach, expect, inject, test } from "vitest";
import { criarBd } from "@/db/conexao";
import { registrosAcesso } from "@/db/schema";
import { alterarConfiguracoes, lerConfiguracoes } from "@/lib/configuracoes";
import { alterarServidor, autenticarAgente, criarServidor, trocarToken } from "@/lib/servidores";
import { lerSituacao } from "@/lib/situacao";
import { criarUsuario, entrar } from "@/lib/usuarios";

const { bd, conexao } = criarBd(inject("urlBancoTeste"));
const PADRAO = { nome_organizacao: "", retencao_dias: 90, sem_sinal_minutos: 5, disco_livre_minimo: 10, sessao_horas: 12 };
const voltarAoPadrao = () => conexao`update configuracoes set ${conexao(PADRAO)}`;
afterAll(async () => {
  await voltarAoPadrao();
  await conexao.end();
});
beforeEach(async () => {
  await conexao`truncate registros_acesso, sessoes, filtros_salvos, usuarios, eventos, medicoes, lacunas, servidores`;
  await voltarAoPadrao();
});

const autor = { usuarioId: null, ip: "192.0.2.9" };
const base = { nomeOrganizacao: "", retencaoDias: "90", semSinalMinutos: "5", discoLivreMinimo: "10", sessaoHoras: "12" };
const registros = async () => (await bd.select().from(registrosAcesso)).map(({ acao, detalhes }) => ({ acao, detalhes }));

test("salva, registra só o que mudou e não registra quando nada muda", async () => {
  expect(await alterarConfiguracoes(bd, autor, base, false)).toBe(false);
  expect(await alterarConfiguracoes(bd, autor, { ...base, nomeOrganizacao: " Exemplo ", semSinalMinutos: "15" }, false)).toBe(true);
  expect(await lerConfiguracoes(bd)).toMatchObject({ nomeOrganizacao: "Exemplo", semSinalMinutos: 15, retencaoDias: 90 });
  expect(await registros()).toEqual([
    { acao: "configuracoes_alteradas", detalhes: { "organização": "Exemplo", "avisar agente sem sinal após": "de 5 para 15 minutos" } },
  ]);
});

test("diminuir a retenção exige confirmação, aumentar não", async () => {
  await expect(alterarConfiguracoes(bd, autor, { ...base, retencaoDias: "30" }, false)).rejects.toThrow("apaga de vez");
  expect((await lerConfiguracoes(bd)).retencaoDias).toBe(90);
  await alterarConfiguracoes(bd, autor, { ...base, retencaoDias: "30" }, true);
  await alterarConfiguracoes(bd, autor, { ...base, retencaoDias: "120" }, false);
  expect((await lerConfiguracoes(bd)).retencaoDias).toBe(120);
});

test.each([
  { retencaoDias: "0" },
  { retencaoDias: "" },
  { semSinalMinutos: "1" },
  { discoLivreMinimo: "51" },
  { sessaoHoras: "1.5" },
  { sessaoHoras: "abc" },
  { nomeOrganizacao: "x".repeat(61) },
])("recusa %o", async (errado) => {
  await expect(alterarConfiguracoes(bd, autor, { ...base, ...errado }, true)).rejects.toThrow();
  expect(await registros()).toEqual([]);
});

test("a duração da sessão vale na entrada seguinte", async () => {
  await alterarConfiguracoes(bd, autor, { ...base, sessaoHoras: "2" }, false);
  const usuario = await criarUsuario(bd, autor, { login: "ana.teste", nome: "Ana", papel: "tecnico" });
  const { expiraEm } = await entrar(bd, usuario, null, null);
  const horas = (expiraEm.getTime() - Date.now()) / 3_600_000;
  expect(horas).toBeGreaterThan(1.9);
  expect(horas).toBeLessThanOrEqual(2);
});

test("o tempo sem sinal segue a configuração", async () => {
  const { id } = await criarServidor(bd, "DC01");
  await conexao`update servidores set ultimo_sinal_em = now() - interval '10 minutes' where id = ${id}`;
  const falhas = async () => (await lerSituacao(bd, new Date(0)))[0].falhasDeColeta.length;
  expect(await falhas()).toBe(1);
  await alterarConfiguracoes(bd, autor, { ...base, semSinalMinutos: "20" }, false);
  expect(await falhas()).toBe(0);
});

test("desativar recusa o agente, e trocar o token invalida o anterior", async () => {
  const { id, token } = await criarServidor(bd, "DC01", autor);
  const entra = async (t: string) => Boolean(await autenticarAgente(bd, `Bearer ${t}`));
  await alterarServidor(bd, autor, id, { nome: "DC01", ativo: false });
  expect(await entra(token)).toBe(false);
  await alterarServidor(bd, autor, id, { nome: "DC01-novo", ativo: true });
  expect(await entra(token)).toBe(true);
  const novo = await trocarToken(bd, autor, id);
  expect([await entra(token), await entra(novo.token)]).toEqual([false, true]);
  const feitos = await registros();
  expect(feitos.map((r) => r.acao)).toEqual(["servidor_criado", "servidor_alterado", "servidor_alterado", "token_trocado"]);
  expect(JSON.stringify(feitos)).not.toContain("obs_");
});

test("não aceita nome vazio nem repetido, sem diferenciar maiúsculas", async () => {
  await criarServidor(bd, "DC01");
  const { id } = await criarServidor(bd, "DC02");
  await expect(criarServidor(bd, " dc01 ")).rejects.toThrow("Já existe");
  await expect(alterarServidor(bd, autor, id, { nome: "dc01", ativo: true })).rejects.toThrow("Já existe");
  await expect(criarServidor(bd, "  ")).rejects.toThrow("Informe o nome");
});
