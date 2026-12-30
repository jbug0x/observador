import { afterAll, beforeEach, expect, inject, test } from "vitest";
import { criarBd } from "@/db/conexao";
import { registrosAcesso, sessoes, usuarios } from "@/db/schema";
import { escaparFiltro, lerSid, type Diretorio, type PessoaAd, type Recusa } from "@/lib/ad";
import { usuarioDaSessao } from "@/lib/sessoes";
import { alterarUsuario, criarUsuario, entrar, importarUsuario, procurarNoAd, redefinirSenha, removerUsuario, trocarSenha } from "@/lib/usuarios";

const { bd, conexao } = criarBd(inject("urlBancoTeste"));
afterAll(() => conexao.end());
beforeEach(async () => {
  await conexao`truncate registros_acesso, sessoes, filtros_salvos, usuarios`;
});

const sistema = { usuarioId: null, ip: null };
const SENHA = "senha do windows";
const pessoa = (login: string, rid = 1104): PessoaAd => ({ sid: `S-1-5-21-1-2-3-${rid}`, login, nome: `Pessoa ${login}` });

function adFalso(pessoas: PessoaAd[], recusa?: Recusa) {
  let consultas = 0;
  const responder = <T>(senha: string, valor: T) => {
    consultas++;
    return recusa || senha !== SENHA ? { recusa: recusa ?? ("senha" as const) } : { valor };
  };
  const diretorio: Diretorio = {
    conferir: async ({ login, senha }) => responder(senha, pessoas.find((p) => p.login === login) ?? null),
    procurar: async ({ senha }) => responder(senha, pessoas),
  };
  return { diretorio, consultas: () => consultas };
}
const motivos = async () => (await bd.select().from(registrosAcesso)).flatMap((r) => r.detalhes.motivo ?? []);

test("importa com o papel escolhido e entra com a senha do Windows", async () => {
  const ana = pessoa("ana.ad");
  const { diretorio } = adFalso([ana]);
  const busca = { login: "ana.ad", senha: SENHA, texto: "ana" };
  expect(await procurarNoAd(bd, sistema, busca, diretorio)).toEqual([{ ...ana, jaImportada: false }]);
  await importarUsuario(bd, sistema, { ...ana, papel: "auditor" });
  expect(await procurarNoAd(bd, sistema, busca, diretorio)).toEqual([{ ...ana, jaImportada: true }]);

  const { valor, expiraEm } = await entrar(bd, { login: "ANA.ad", senha: SENHA }, null, diretorio);
  expect(await usuarioDaSessao(bd, valor)).toMatchObject({ papel: "auditor", trocarSenha: false, sid: ana.sid });
  expect(expiraEm.getTime() - Date.now()).toBeLessThanOrEqual(8 * 3_600_000);
  const tudo = [await bd.select().from(usuarios), await bd.select().from(sessoes), await bd.select().from(registrosAcesso)];
  expect(JSON.stringify(tudo)).not.toContain(SENHA);
});

test("quem não foi importado ou está desativado não entra nem gera consulta ao AD", async () => {
  const bia = pessoa("bia.ad");
  const ad = adFalso([bia]);
  const dados = { login: "bia.ad", senha: SENHA };
  await expect(entrar(bd, dados, "192.0.2.1", ad.diretorio)).rejects.toThrow("incorretos");
  await importarUsuario(bd, sistema, { ...bia, papel: "tecnico" });
  const [{ id }] = await bd.select().from(usuarios);
  await alterarUsuario(bd, sistema, id, { nome: "Bia", papel: "tecnico", ativo: false });
  await expect(entrar(bd, dados, "192.0.2.2", ad.diretorio)).rejects.toThrow("incorretos");
  expect(ad.consultas()).toBe(0);
  expect(await motivos()).toEqual(["login desconhecido", "usuário desativado"]);
});

test("uma conta nova com o mesmo login não herda o acesso", async () => {
  await importarUsuario(bd, sistema, { ...pessoa("caio.ad", 1), papel: "administrador" });
  const { diretorio } = adFalso([pessoa("caio.ad", 2)]);
  await expect(entrar(bd, { login: "caio.ad", senha: SENHA }, null, diretorio)).rejects.toThrow("incorretos");
});

test("para de consultar o AD antes de bloquear a conta no domínio", async () => {
  await importarUsuario(bd, sistema, { ...pessoa("davi.ad"), papel: "tecnico" });
  const ad = adFalso([pessoa("davi.ad")]);
  for (let i = 0; i < 12; i++) {
    await expect(entrar(bd, { login: "davi.ad", senha: "errada" }, `192.0.2.${i % 3}`, ad.diretorio)).rejects.toThrow();
  }
  expect(ad.consultas()).toBe(4);
});

test("senha vencida e AD fora do ar têm mensagem própria, e o login local continua valendo", async () => {
  await importarUsuario(bd, sistema, { ...pessoa("eva.ad"), papel: "tecnico" });
  const dados = { login: "eva.ad", senha: SENHA };
  await expect(entrar(bd, dados, null, adFalso([], "vencida").diretorio)).rejects.toThrow("venceu");
  const fora = adFalso([], "sem resposta").diretorio;
  await expect(entrar(bd, dados, null, fora)).rejects.toThrow("falar com o AD");
  await expect(entrar(bd, dados, null, null)).rejects.toThrow("falar com o AD");
  const local = await criarUsuario(bd, sistema, { login: "local.teste", nome: "Local", papel: "administrador" });
  await entrar(bd, local, null, fora);
});

test("não há senha para trocar ou redefinir, e dá para remover e importar de novo", async () => {
  const gil = { ...pessoa("gil.ad"), papel: "tecnico" };
  await importarUsuario(bd, sistema, gil);
  const [{ id }] = await bd.select().from(usuarios);
  await expect(trocarSenha(bd, { usuarioId: id, ip: null }, SENHA, "uma frase bem comprida")).rejects.toThrow("Windows");
  await expect(redefinirSenha(bd, sistema, id)).rejects.toThrow("Windows");
  await expect(importarUsuario(bd, sistema, { ...gil, login: "outro.ad" })).rejects.toThrow("já foi importada");
  await removerUsuario(bd, sistema, id);
  await importarUsuario(bd, sistema, gil);
});

test("importar não assume um login local", async () => {
  await criarUsuario(bd, sistema, { login: "hugo.ad", nome: "Hugo", papel: "tecnico" });
  await expect(importarUsuario(bd, sistema, { ...pessoa("hugo.ad"), papel: "administrador" })).rejects.toThrow("já existe");
  await expect(importarUsuario(bd, sistema, { papel: "tecnico" })).rejects.toThrow("Escolha uma pessoa");
});

test("escapa o filtro e lê o SID", () => {
  expect(escaparFiltro("a*)(b\\")).toBe("a\\2a\\29\\28b\\5c");
  expect(lerSid(Buffer.from("010500000000000515000000010000000200000003000000f4010000", "hex"))).toBe("S-1-5-21-1-2-3-500");
});
