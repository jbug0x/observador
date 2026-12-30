// De onde os avisos saem: a conta de envio, configurada pela tela, e o envio por SMTP, feito pelo worker.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { rootCertificates } from "node:tls";
import { isNull } from "drizzle-orm";
import { createTransport } from "nodemailer";
import { z } from "zod";
import type { Bd, BdOuTransacao } from "@/db/conexao";
import { avisos, configuracoes, contaEmail, SEGURANCAS_EMAIL } from "@/db/schema";
import { ErroDeUso, validar } from "./erros";
import { registrar, type Autor } from "./registros";

export type Mensagem = { para: string[]; assunto: string; texto: string };
export type Enviar = (mensagem: Mensagem) => Promise<void>;

const ESPERA_MS = 15_000;

export const SEGURANCAS = {
  starttls: "STARTTLS (porta 587)",
  tls: "TLS (porta 465)",
  nenhuma: "Nenhuma (porta 25, só rede interna)",
} as const satisfies Record<(typeof SEGURANCAS_EMAIL)[number], string>;

/** A chave vem da senha do banco, que não está dentro dele: uma cópia do banco sozinha não revela a senha. */
function chave() {
  const segredo = decodeURIComponent(new URL(process.env.DATABASE_URL ?? "postgres://indefinido").password);
  if (!segredo) throw new Error("DATABASE_URL sem senha: não dá para guardar a senha do e-mail.");
  return Buffer.from(hkdfSync("sha256", segredo, "", "observador/conta-email", 32));
}

function cifrar(texto: string) {
  const iv = randomBytes(12);
  const cifra = createCipheriv("aes-256-gcm", chave(), iv);
  const corpo = Buffer.concat([cifra.update(texto, "utf8"), cifra.final()]);
  return Buffer.concat([iv, cifra.getAuthTag(), corpo]).toString("base64");
}

function decifrar(guardado: string) {
  const dados = Buffer.from(guardado, "base64");
  try {
    const cifra = createDecipheriv("aes-256-gcm", chave(), dados.subarray(0, 12), { authTagLength: 16 });
    cifra.setAuthTag(dados.subarray(12, 28));
    return Buffer.concat([cifra.update(dados.subarray(28)), cifra.final()]).toString("utf8");
  } catch {
    throw new Error("A senha do e-mail não pôde ser lida, porque a senha do banco mudou. Digite-a de novo em Configurações.");
  }
}

/** Sem a senha: é o que a tela pode mostrar. */
export async function lerContaEmail(bd: BdOuTransacao) {
  const [conta] = await bd.select().from(contaEmail);
  if (!conta) return null;
  const { servidor, porta, seguranca, usuario, remetente } = conta;
  return { servidor, porta, seguranca, usuario, remetente, temSenha: conta.senhaCifrada !== null };
}

const esquema = z.object({
  servidor: z
    .string()
    .trim()
    .toLowerCase()
    .max(253)
    .regex(/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/, "Servidor: use só o nome ou o IP, como smtp.exemplo.local."),
  porta: z.coerce.number("Porta: use um número de 1 a 65535.").int("Porta: use um número de 1 a 65535.").min(1, "Porta: use um número de 1 a 65535.").max(65535, "Porta: use um número de 1 a 65535."),
  seguranca: z.enum(SEGURANCAS_EMAIL, "Escolha a proteção da conexão."),
  usuario: z.string().trim().max(200, "Usuário: use até 200 caracteres."),
  senha: z.string().max(500, "Senha: use até 500 caracteres."),
  remetente: z.string().trim().pipe(z.email("Remetente: informe um endereço de e-mail completo.")),
});

export async function alterarContaEmail(bd: Bd, autor: Autor, dados: unknown) {
  const { senha, ...novo } = validar(esquema, dados);
  if (novo.usuario && novo.seguranca === "nenhuma") {
    throw new ErroDeUso("Sem proteção, a senha passaria aberta pela rede. Escolha STARTTLS ou TLS, ou deixe o usuário vazio.");
  }
  if (senha && !novo.usuario) throw new ErroDeUso("Informe o usuário ou deixe a senha vazia.");
  return bd.transaction(async (tx) => {
    // A linha única de configuracoes serve de trava, porque a conta pode ainda não existir.
    await tx.select({ id: configuracoes.id }).from(configuracoes).for("update");
    const [atual] = await tx.select().from(contaEmail);
    const mudou = (campo: keyof typeof novo) => atual?.[campo] !== novo[campo];
    const outroDestino = mudou("servidor") || mudou("porta") || mudou("seguranca") || mudou("usuario");
    if (novo.usuario && !senha && (outroDestino || !atual?.senhaCifrada)) {
      throw new ErroDeUso(atual?.senhaCifrada ? "Digite a senha de novo: ela só é usada no servidor e com o usuário para os quais foi informada." : "Informe a senha.");
    }
    if (atual && !outroDestino && !mudou("remetente") && !senha) return false;
    const senhaCifrada = !novo.usuario ? null : senha ? cifrar(senha) : atual!.senhaCifrada;
    await tx.insert(contaEmail).values({ ...novo, senhaCifrada }).onConflictDoUpdate({ target: contaEmail.id, set: { ...novo, senhaCifrada } });
    // Ao ligar, só conta o que acontecer dali em diante. O que esperava na fila tenta logo pela conta nova.
    if (!atual) await tx.update(configuracoes).set({ avisosDesde: new Date() });
    await tx.update(avisos).set({ proximaEm: new Date() }).where(isNull(avisos.enviadoEm));
    await registrar(tx, autor, "configuracoes_alteradas", {
      "conta de e-mail": [`${novo.servidor}:${novo.porta}`, novo.seguranca, novo.usuario || "sem usuário", `remetente ${novo.remetente}`].join(", "),
      ...(senha && { "senha do e-mail": "trocada" }),
    });
    return true;
  });
}

export async function removerContaEmail(bd: Bd, autor: Autor) {
  await bd.transaction(async (tx) => {
    const removidas = await tx.delete(contaEmail).returning({ id: contaEmail.id });
    if (removidas.length > 0) await registrar(tx, autor, "configuracoes_alteradas", { "conta de e-mail": "removida" });
  });
}

export async function abrirCorreio(bd: Bd): Promise<Enviar> {
  const [conta] = await bd.select().from(contaEmail);
  if (!conta) throw new Error("Nenhuma conta de e-mail configurada.");
  const ca = process.env.CA_INTERNA;
  const correio = createTransport({
    host: conta.servidor,
    port: conta.porta,
    secure: conta.seguranca === "tls",
    requireTLS: conta.seguranca === "starttls",
    ignoreTLS: conta.seguranca === "nenhuma",
    auth: conta.senhaCifrada ? { user: conta.usuario, pass: decifrar(conta.senhaCifrada) } : undefined,
    // Aceita tanto um serviço público quanto um servidor com certificado da CA interna.
    tls: { minVersion: "TLSv1.2", ca: ca ? [...rootCertificates, readFileSync(ca, "utf8")] : undefined },
    connectionTimeout: ESPERA_MS,
    greetingTimeout: ESPERA_MS,
    socketTimeout: ESPERA_MS,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return async ({ para, assunto, texto }) => {
    await correio.sendMail({
      from: { name: "Observador", address: conta.remetente },
      to: para,
      subject: assunto,
      text: texto,
      headers: { "Auto-Submitted": "auto-generated" },
    });
  };
}
