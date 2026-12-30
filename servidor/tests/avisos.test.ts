import { createServer, type Server } from "node:net";
import { afterAll, afterEach, beforeEach, expect, inject, test, vi } from "vitest";
import { criarBd } from "@/db/conexao";
import { avisados, avisos, contaEmail, registrosAcesso } from "@/db/schema";
import { alterarAvisos, enviarPendentes, montarEmail, pedirTeste, procurarAvisos } from "@/lib/avisos";
import { lerConfiguracoes } from "@/lib/configuracoes";
import { abrirCorreio, alterarContaEmail, lerContaEmail, removerContaEmail, type Mensagem } from "@/lib/email";
import { alterarServidor, criarServidor } from "@/lib/servidores";

const { bd, conexao } = criarBd(inject("urlBancoTeste"));
const desligar = () => conexao`update configuracoes set avisos_para = '{}', avisar_bloqueios = true, avisar_servidores = true, avisar_graves = true, avisos_desde = now() - interval '1 day'`;
afterAll(async () => {
  await conexao`truncate conta_email`;
  await desligar();
  await conexao.end();
});
const autor = { usuarioId: null, ip: null };
const conta = { servidor: "smtp.exemplo.local", porta: "587", seguranca: "starttls", usuario: "observador", senha: "senha-de-teste", remetente: "observador@exemplo.local" };
let dc1: number, dc2: number;
beforeEach(async () => {
  await conexao`truncate conta_email, avisos, avisados, registros_acesso, sessoes, filtros_salvos, usuarios, eventos, medicoes, lacunas, servidores`;
  await desligar();
  dc1 = (await criarServidor(bd, "DC01")).id;
  dc2 = (await criarServidor(bd, "DC02")).id;
  await alterarContaEmail(bd, autor, conta);
  await conexao`truncate registros_acesso`;
});
afterEach(() => vi.unstubAllEnvs());

const tudo = { avisosPara: "ti@exemplo.local", avisarBloqueios: true, avisarServidores: true, avisarGraves: true };
const MINUTO = 60_000;
const MUITO = 24 * 60 * MINUTO;
/** Liga como se tivesse sido há um dia. */
async function ligar(dados = {}) {
  await alterarAvisos(bd, autor, { ...tudo, ...dados });
  await conexao`update configuracoes set avisos_desde = now() - interval '1 day'`;
}
let registro = 1;
const chega = (servidor: number, id: number, minutos: number, extra: { sid?: string; nome?: string; maquina?: string; canal?: string } = {}) => conexao`
  insert into eventos (servidor_id, canal, registro, ocorrido_em, provedor, evento_id, alvo_nome, alvo_sid, maquina, dados)
  values (${servidor}, ${extra.canal ?? "Security"}, ${registro++}, now() - make_interval(secs => ${minutos * 60}), 'x', ${id}, ${extra.nome ?? "maria.teste"}, ${extra.sid ?? "S-1-1"}, ${extra.maquina ?? null}, '{}')`;
const fila = () => bd.select().from(avisos).orderBy(avisos.id);
const procurar = (agora = new Date(), ligadoHa = MUITO) => procurarAvisos(bd, ligadoHa, agora);

test("sem destinatário, nada é avisado", async () => {
  await chega(dc1, 4740, 5);
  expect(await procurar()).toBe(0);
  expect(await fila()).toEqual([]);
});

test("um bloqueio visto por dois servidores vira um aviso, uma vez só", async () => {
  await ligar();
  await chega(dc1, 4740, 5);
  await chega(dc2, 4740, 4.9, { maquina: "PC-021" });
  expect(await procurar()).toBe(1);
  expect(await procurar()).toBe(0);
  const [a, ...resto] = await fila();
  expect(resto).toEqual([]);
  expect(a.assunto).toBe("[Observador] Conta bloqueada: maria.teste");
  expect(a.texto).toContain("Computador: PC-021");
  expect(a.texto).toContain("DC01, DC02");
  // Um registro atrasado, de pouco antes, é o mesmo bloqueio.
  await chega(dc1, 4740, 6);
  expect(await procurar()).toBe(0);
});

test("a mesma conta avisa no máximo uma vez por hora, e as outras não esperam", async () => {
  await ligar();
  for (const m of [200, 170, 80]) await chega(dc1, 4740, m);
  await chega(dc1, 4740, 168, { nome: "jose.teste", sid: "S-1-2" });
  expect(await procurar()).toBe(3); // maria em 200 e 80, jose em 168
  expect((await fila())[0].assunto).toMatch(/^\[Observador\] 3 avisos: Conta bloqueada: maria\.teste/);
});

test("espera alguns segundos pelo outro servidor antes de avisar", async () => {
  await ligar();
  await chega(dc1, 4740, 0.05);
  expect(await procurar()).toBe(0);
  expect(await procurar(new Date(Date.now() + 20_000))).toBe(1);
});

test("ao ligar, o que já passou não avisa", async () => {
  await chega(dc1, 4740, 5);
  await chega(dc1, 1102, 5);
  await alterarAvisos(bd, autor, tudo);
  expect(await procurar()).toBe(0);
});

test("log apagado e queda avisam uma vez, e outro evento com o mesmo número não", async () => {
  await ligar({ avisarBloqueios: false });
  await chega(dc1, 1102, 10);
  await chega(dc1, 6008, 9, { canal: "System" });
  await chega(dc1, 41, 8, { canal: "Security" });
  await chega(dc1, 4740, 7);
  expect(await procurar()).toBe(2);
  expect(await procurar()).toBe(0);
  expect((await fila())[0].texto).toContain("Log de Segurança apagado: DC01");
});

test("mais de 30 graves já avisados não escondem um novo", async () => {
  await ligar();
  for (let i = 0; i < 31; i++) await chega(dc1, 1102, 100 + i);
  await procurar();
  await chega(dc1, 1102, 1);
  expect(await procurar()).toBe(1);
});

const sinal = (servidor: number, minutos: number) => conexao`update servidores set ultimo_sinal_em = now() - make_interval(mins => ${minutos}) where id = ${servidor}`;

test("sem sinal avisa ao parar e ao voltar, e ignora quem nunca enviou", async () => {
  await ligar();
  await sinal(dc1, 1);
  expect(await procurar()).toBe(0);
  await sinal(dc1, 10);
  expect(await procurar(new Date(), 2 * MINUTO)).toBe(0); // o Observador acabou de voltar
  expect(await procurar()).toBe(1);
  expect(await procurar()).toBe(0);
  await sinal(dc1, 0);
  expect(await procurar()).toBe(1);
  expect((await fila()).map((a) => a.assunto)).toEqual(["[Observador] Servidor sem sinal: DC01", "[Observador] Servidor voltou ao normal: DC01"]);
});

test("desligar o aviso ou o servidor esquece o problema em aberto", async () => {
  await ligar();
  await sinal(dc1, 10);
  await procurar();
  await alterarAvisos(bd, autor, { ...tudo, avisarServidores: false });
  await sinal(dc1, 0);
  expect(await procurar()).toBe(0);
  await ligar();
  await sinal(dc1, 10);
  expect(await procurar()).toBe(1);
  await alterarServidor(bd, autor, dc1, { nome: "DC01", ativo: false });
  await alterarServidor(bd, autor, dc1, { nome: "DC01", ativo: true });
  await sinal(dc1, 0);
  expect(await procurar()).toBe(0);
});

test("confere os endereços e registra a mudança", async () => {
  await expect(alterarAvisos(bd, autor, { ...tudo, avisosPara: "ti@exemplo.local, errado" })).rejects.toThrow("Confira os endereços");
  await expect(alterarAvisos(bd, autor, { ...tudo, avisosPara: Array.from({ length: 11 }, (_, i) => `a${i}@exemplo.local`).join(",") })).rejects.toThrow("até 10");
  expect(await alterarAvisos(bd, autor, { ...tudo, avisosPara: " TI@exemplo.local; b@exemplo.local\nti@exemplo.local" })).toBe(true);
  expect((await lerConfiguracoes(bd)).avisosPara).toEqual(["ti@exemplo.local", "b@exemplo.local"]);
  expect((await bd.select().from(registrosAcesso)).map((r) => r.detalhes)).toEqual([{ "avisos para": "ti@exemplo.local b@exemplo.local" }]);
});

test("se o envio falha, guarda o motivo, espera e tenta de novo até um dia", async () => {
  await expect(pedirTeste(bd, "Ana")).rejects.toThrow("Salve ao menos um");
  await ligar();
  await pedirTeste(bd, "Ana");
  await expect(pedirTeste(bd, "Ana")).rejects.toThrow("Já há");
  vi.spyOn(console, "error").mockImplementation(() => {});
  const enviados: Mensagem[] = [];
  const falha = async () => async () => Promise.reject(new Error("servidor recusou"));
  const certo = async () => async (m: Mensagem) => void enviados.push(m);
  const daqui = (minutos: number) => new Date(Date.now() + minutos * MINUTO);
  await enviarPendentes(bd, falha);
  expect((await fila())[0]).toMatchObject({ erro: "servidor recusou", tentativas: 1, enviadoEm: null });
  await enviarPendentes(bd, certo);
  expect(enviados).toHaveLength(0); // ainda na espera
  await enviarPendentes(bd, certo, daqui(25 * 60));
  expect(enviados).toHaveLength(0); // passou de um dia
  await enviarPendentes(bd, certo, daqui(2));
  await enviarPendentes(bd, certo, daqui(3));
  expect(enviados).toHaveLength(1);
  expect(enviados[0].para).toEqual(["ti@exemplo.local"]);
  expect((await fila())[0]).toMatchObject({ erro: null, tentativas: 2 });
});

test("o assunto fica em uma linha, com tamanho limitado", () => {
  const { assunto } = montarEmail([{ titulo: `Conta bloqueada: a\r\nBcc: x@exemplo.local ${"y".repeat(200)}`, linhas: [] }], undefined);
  expect(assunto).not.toMatch(/[\r\n]/);
  expect(assunto.length).toBe(150);
  const muitos = montarEmail(Array.from({ length: 40 }, (_, i) => ({ titulo: `T${i}`, linhas: [] })), "obs.exemplo.local");
  expect(muitos.texto).toContain("E mais 10.");
  expect(muitos.texto).toContain("https://obs.exemplo.local/");
});

/** Servidor SMTP mínimo, sem criptografia. */
async function smtpFalso() {
  const recebido: string[] = [];
  const servidor: Server = createServer((s) => {
    let corpo = false;
    s.on("error", () => {});
    s.write("220 teste\r\n");
    s.on("data", (b) => {
      const texto = b.toString();
      recebido.push(texto);
      if (corpo) {
        if (texto.endsWith("\r\n.\r\n")) {
          corpo = false;
          s.write("250 ok\r\n");
        }
      } else if (/^DATA/i.test(texto)) {
        corpo = true;
        s.write("354 manda\r\n");
      } else s.write(/^QUIT/i.test(texto) ? "221 tchau\r\n" : "250 ok\r\n");
    });
  });
  await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
  return { recebido, porta: (servidor.address() as { port: number }).port, fechar: () => servidor.close() };
}
const mensagem = { para: ["ti@exemplo.local"], assunto: "Conta bloqueada", texto: "Olá" };

test("envia por SMTP e não manda a senha nem o aviso se a proteção pedida não existir", async () => {
  const smtp = await smtpFalso();
  const local = { ...conta, servidor: "127.0.0.1", porta: smtp.porta };
  try {
    await alterarContaEmail(bd, autor, { ...local, seguranca: "nenhuma", usuario: "", senha: "" });
    await (await abrirCorreio(bd))(mensagem);
    expect(smtp.recebido.join("")).toMatch(/RCPT TO:<ti@exemplo.local>[\s\S]*Subject: Conta bloqueada/);
    smtp.recebido.length = 0;
    await alterarContaEmail(bd, autor, local);
    await expect((await abrirCorreio(bd))(mensagem)).rejects.toThrow();
    expect(smtp.recebido.join("")).not.toMatch(/AUTH|RCPT|Subject/);
  } finally {
    smtp.fechar();
  }
});

test("a senha fica cifrada no banco e fora da tela e dos registros", async () => {
  await alterarContaEmail(bd, autor, { ...conta, senha: "outra-senha" });
  const tudoGravado = JSON.stringify([await bd.select().from(contaEmail), await lerContaEmail(bd), await bd.select().from(registrosAcesso)]);
  expect(tudoGravado).not.toMatch(/outra-senha/);
  expect(await lerContaEmail(bd)).toEqual({ servidor: "smtp.exemplo.local", porta: 587, seguranca: "starttls", usuario: "observador", remetente: "observador@exemplo.local", temSenha: true });
  await abrirCorreio(bd);
  vi.stubEnv("DATABASE_URL", "postgres://observador:nova@127.0.0.1/x");
  await expect(abrirCorreio(bd)).rejects.toThrow("Digite-a de novo");
});

test("a senha guardada não é usada em outro servidor, porta, proteção ou usuário", async () => {
  const semSenha = { ...conta, senha: "" };
  expect(await alterarContaEmail(bd, autor, semSenha)).toBe(false);
  for (const troca of [{ servidor: "outro.exemplo.local" }, { porta: "465" }, { seguranca: "tls" }, { usuario: "outro" }]) {
    await expect(alterarContaEmail(bd, autor, { ...semSenha, ...troca })).rejects.toThrow("Digite a senha de novo");
  }
  expect(await alterarContaEmail(bd, autor, { ...semSenha, remetente: "novo@exemplo.local" })).toBe(true);
  expect(await lerContaEmail(bd)).toMatchObject({ remetente: "novo@exemplo.local", temSenha: true });
  // Sem usuário, a senha guardada é apagada.
  await alterarContaEmail(bd, autor, { ...semSenha, usuario: "" });
  expect((await lerContaEmail(bd))?.temSenha).toBe(false);
});

test("recusa uma conta mal preenchida", async () => {
  for (const [troca, erro] of [
    [{ servidor: "smtp://exemplo.local" }, "Servidor"],
    [{ porta: "0" }, "Porta"],
    [{ porta: "" }, "Porta"],
    [{ remetente: "observador" }, "Remetente"],
    [{ seguranca: "ssl" }, "proteção"],
    [{ seguranca: "nenhuma" }, "aberta pela rede"],
    [{ usuario: "" }, "Informe o usuário"],
  ] as const) {
    await expect(alterarContaEmail(bd, autor, { ...conta, ...troca })).rejects.toThrow(erro);
  }
});

test("sem conta de e-mail nada é avisado, e ao configurar só conta dali em diante", async () => {
  await ligar();
  await removerContaEmail(bd, autor);
  await chega(dc1, 1102, 5);
  expect(await procurar()).toBe(0);
  await expect(pedirTeste(bd, "Ana")).rejects.toThrow("Configure a conta");
  await expect(alterarContaEmail(bd, autor, { ...conta, senha: "" })).rejects.toThrow("Informe a senha");
  await alterarContaEmail(bd, autor, conta);
  expect(await procurar()).toBe(0);
});

test("o que foi avisado há muito tempo é esquecido", async () => {
  const { limparAvisos } = await import("@/lib/avisos");
  await ligar();
  await chega(dc1, 4740, 5);
  await procurar();
  await limparAvisos(bd, new Date(Date.now() - 90 * MUITO), new Date());
  expect([(await fila()).length, (await bd.select().from(avisados)).length]).toEqual([1, 1]);
  await limparAvisos(bd, new Date(Date.now() + MINUTO), new Date(Date.now() + 5 * MUITO));
  expect([(await fila()).length, (await bd.select().from(avisados)).length]).toEqual([0, 0]);
});
