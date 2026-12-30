import { desc, eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, inject, test } from "vitest";
import { criarBd } from "@/db/conexao";
import { filtrosSalvos, PAPEIS, registrosAcesso, sessoes, usuarios } from "@/db/schema";
import { pode, type Permissao } from "@/lib/papeis";
import { listarRegistros } from "@/lib/registros";
import { usuarioDaSessao } from "@/lib/sessoes";
import { criarFreio } from "@/lib/tentativas";
import { alterarUsuario, criarUsuario, entrar, listarUsuarios, redefinirSenha, removerUsuario, trocarSenha } from "@/lib/usuarios";

const { bd, conexao } = criarBd(inject("urlBancoTeste"));
afterAll(() => conexao.end());

const sistema = { usuarioId: null, ip: null };
const NOVA = "uma frase bem comprida";
let ip = 0;
/** Cada teste usa um endereço, para um não esgotar as tentativas do outro. */
const outroIp = () => `192.0.2.${++ip}`;

beforeEach(async () => {
  await conexao`truncate registros_acesso, sessoes, filtros_salvos, usuarios`;
});

async function criar(login: string, papel: (typeof PAPEIS)[number] = "tecnico") {
  const { senha } = await criarUsuario(bd, sistema, { login, nome: `Pessoa ${login}`, papel });
  const [{ id }] = await bd.select({ id: usuarios.id }).from(usuarios).where(eq(usuarios.login, login)).orderBy(desc(usuarios.id));
  return { id, login, senha };
}
const ultimaAcao = async () => (await bd.select().from(registrosAcesso).orderBy(desc(registrosAcesso.id)).limit(1))[0];

test("entra com a senha temporária e é obrigado a trocar", async () => {
  const u = await criar("ana.teste");
  const { valor } = await entrar(bd, { login: " ANA.teste ", senha: u.senha }, outroIp());
  expect(await usuarioDaSessao(bd, valor)).toMatchObject({ login: "ana.teste", trocarSenha: true });

  const nova = await trocarSenha(bd, { usuarioId: u.id, ip: null }, u.senha, NOVA);
  expect(await usuarioDaSessao(bd, valor)).toBeNull();
  expect(await usuarioDaSessao(bd, nova.valor)).toMatchObject({ trocarSenha: false });
  await expect(entrar(bd, { login: u.login, senha: u.senha }, outroIp())).rejects.toThrow("incorretos");
  await entrar(bd, { login: u.login, senha: NOVA }, outroIp());
});

test("o banco não guarda senha nem valor da sessão", async () => {
  const u = await criar("bia.teste");
  const { valor } = await entrar(bd, { login: u.login, senha: u.senha }, null);
  const tudo = JSON.stringify([
    await bd.select().from(usuarios),
    await bd.select().from(sessoes),
    await bd.select().from(registrosAcesso),
  ]);
  expect(tudo).not.toContain(u.senha);
  expect(tudo).not.toContain(valor);
});

test("a mesma mensagem para login inexistente, senha errada e desativado", async () => {
  const u = await criar("caio.teste");
  await alterarUsuario(bd, sistema, u.id, { nome: "Caio", papel: "tecnico", ativo: false });
  const erros = [];
  for (const dados of [
    { login: "minha-senha-secreta", senha: "x" },
    { login: u.login, senha: "errada" },
    { login: u.login, senha: u.senha },
  ]) {
    erros.push(await entrar(bd, dados, outroIp()).catch((e: Error) => e.message));
  }
  expect(new Set(erros)).toEqual(new Set(["Login ou senha incorretos."]));
  // O que foi digitado no campo errado não fica gravado.
  expect(JSON.stringify(await bd.select().from(registrosAcesso))).not.toContain("minha-senha-secreta");
});

test("desativar ou redefinir a senha derruba as sessões", async () => {
  const u = await criar("davi.teste");
  const a = await entrar(bd, { login: u.login, senha: u.senha }, null);
  const { senha } = await redefinirSenha(bd, sistema, u.id);
  expect(await usuarioDaSessao(bd, a.valor)).toBeNull();
  const b = await entrar(bd, { login: u.login, senha }, null);
  await alterarUsuario(bd, sistema, u.id, { nome: "Davi", papel: "tecnico", ativo: false });
  expect(await usuarioDaSessao(bd, b.valor)).toBeNull();
});

test("sessão vencida não vale", async () => {
  const u = await criar("eva.teste");
  const { valor } = await entrar(bd, { login: u.login, senha: u.senha }, null);
  await bd.update(sessoes).set({ expiraEm: new Date(Date.now() - 1000) });
  expect(await usuarioDaSessao(bd, valor)).toBeNull();
});

test("senhas fracas são recusadas", async () => {
  const u = await criar("fabio.teste");
  const autor = { usuarioId: u.id, ip: null };
  await expect(trocarSenha(bd, autor, u.senha, "curta")).rejects.toThrow("12 caracteres");
  await expect(trocarSenha(bd, autor, u.senha, u.senha)).rejects.toThrow("diferente");
  await expect(trocarSenha(bd, autor, u.senha, "meu fabio.teste 123")).rejects.toThrow("login");
  await expect(trocarSenha(bd, autor, "errada", NOVA)).rejects.toThrow("incorreta");
});

test("sempre sobra um administrador, mesmo com mudanças simultâneas", async () => {
  const a = await criar("adm.um", "administrador");
  const b = await criar("adm.dois", "administrador");
  const resultados = await Promise.allSettled(
    [a, b].map((u) => alterarUsuario(bd, sistema, u.id, { nome: "X", papel: "consulta", ativo: true })),
  );
  expect(resultados.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  expect(await bd.$count(usuarios, eq(usuarios.papel, "administrador"))).toBe(1);
});

test("remover tira o acesso, libera o login e mantém os registros", async () => {
  const adm = await criar("adm.teste", "administrador");
  const autor = { usuarioId: adm.id, ip: null };
  const u = await criar("ines.teste");
  const { valor } = await entrar(bd, { login: u.login, senha: u.senha }, outroIp());
  await bd.insert(filtrosSalvos).values({ usuarioId: u.id, nome: "Meu", consulta: "q=x" });

  await removerUsuario(bd, autor, u.id);
  expect(await usuarioDaSessao(bd, valor)).toBeNull();
  await expect(entrar(bd, { login: u.login, senha: u.senha }, outroIp())).rejects.toThrow("incorretos");
  expect((await listarUsuarios(bd)).map((x) => x.login)).toEqual(["adm.teste"]);
  expect(await bd.$count(filtrosSalvos)).toBe(0);
  await expect(redefinirSenha(bd, autor, u.id)).rejects.toThrow("não encontrado");
  await expect(removerUsuario(bd, autor, u.id)).rejects.toThrow("não encontrado");
  await expect(alterarUsuario(bd, autor, u.id, { nome: "I", papel: "tecnico", ativo: true })).rejects.toThrow("não encontrado");

  const { linhas } = await listarRegistros(bd, {});
  expect(linhas.find((l) => l.acao === "usuario_removido")).toMatchObject({ login: "adm.teste", detalhes: { login: "ines.teste" } });
  expect(linhas.find((l) => l.acao === "entrou")).toMatchObject({ login: "ines.teste", removidoEm: expect.any(Date) });

  const outra = await criar("ines.teste");
  expect(outra.id).not.toBe(u.id);
  await entrar(bd, { login: outra.login, senha: outra.senha }, outroIp());
});

test("não dá para remover a si mesmo nem o único administrador", async () => {
  const a = await criar("adm.um", "administrador");
  await expect(removerUsuario(bd, { usuarioId: a.id, ip: null }, a.id)).rejects.toThrow("próprio");
  await expect(removerUsuario(bd, sistema, a.id)).rejects.toThrow("único administrador");
  const b = await criar("adm.dois", "administrador");
  const resultados = await Promise.allSettled([
    removerUsuario(bd, { usuarioId: a.id, ip: null }, b.id),
    removerUsuario(bd, { usuarioId: b.id, ip: null }, a.id),
  ]);
  expect(resultados.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  expect(await listarUsuarios(bd)).toHaveLength(1);
});

test("mudanças ficam registradas com autor, endereço e valores", async () => {
  const adm = await criar("adm.teste", "administrador");
  const u = await criar("gil.teste");
  await alterarUsuario(bd, { usuarioId: adm.id, ip: "192.0.2.9" }, u.id, { nome: "Gil", papel: "auditor", ativo: true });
  expect(await ultimaAcao()).toMatchObject({
    usuarioId: adm.id,
    ip: "192.0.2.9",
    acao: "usuario_alterado",
    detalhes: { login: "gil.teste", papel: "tecnico → auditor" },
  });
});

test("login repetido ou inválido é recusado", async () => {
  await criar("hugo.teste");
  await expect(criarUsuario(bd, sistema, { login: "HUGO.teste", nome: "H", papel: "tecnico" })).rejects.toThrow("Já existe");
  await expect(criarUsuario(bd, sistema, { login: "com espaço", nome: "H", papel: "tecnico" })).rejects.toThrow("Login");
  await expect(criarUsuario(bd, sistema, { login: "ok.teste", nome: "H", papel: "deus" })).rejects.toThrow("papel");
});

test("o freio barra por endereço sem trancar a conta para os outros", () => {
  const freio = criarFreio();
  for (let i = 0; i < 5; i++) expect(freio.permitir("ana", "192.0.2.1", 0)).toBe(true);
  expect(freio.permitir("ana", "192.0.2.1", 0)).toBe(false);
  expect(freio.permitir("ana", "192.0.2.2", 0)).toBe(true);
  expect(freio.permitir("ana", "192.0.2.1", 16 * 60 * 1000)).toBe(true);
});

test("o freio também barra tentativas vindas de muitos endereços", () => {
  const freio = criarFreio();
  const aceitas = Array.from({ length: 50 }, (_, i) => freio.permitir("ana", `192.0.2.${i}`, 0)).filter(Boolean);
  expect(aceitas).toHaveLength(30);
});

test("cada papel tem só o combinado", () => {
  const todas: Permissao[] = ["painel", "bloqueios", "servidores", "auditoria", "exportar", "registros", "administrar"];
  const tem = Object.fromEntries(PAPEIS.map((p) => [p, todas.filter((x) => pode(p, x))]));
  expect(tem).toEqual({
    consulta: ["painel"],
    tecnico: ["painel", "bloqueios", "servidores"],
    auditor: ["painel", "bloqueios", "servidores", "auditoria", "exportar", "registros"],
    administrador: todas,
  });
});

test("os registros paginam sem repetir", async () => {
  await bd.insert(registrosAcesso).values(Array.from({ length: 60 }, () => ({ acao: "entrou" })));
  const p1 = await listarRegistros(bd, {});
  const p2 = await listarRegistros(bd, { antesDe: p1.linhas.at(-1)!.id });
  expect([p1.linhas.length, p1.temMais, p2.linhas.length, p2.temMais]).toEqual([50, true, 10, false]);
});
