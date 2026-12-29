import { randomBytes, randomInt, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

// scrypt com os valores recomendados pela OWASP para 32 MB de memória por conferência.
const CUSTO = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const TAMANHO = 32;

const derivar = (senha: string, sal: Buffer, opcoes: ScryptOptions) =>
  new Promise<Buffer>((resolver, falhar) =>
    // NFKC: a mesma senha digitada em teclados diferentes gera os mesmos bytes.
    scrypt(senha.normalize("NFKC"), sal, TAMANHO, opcoes, (erro, chave) => (erro ? falhar(erro) : resolver(chave))),
  );

export async function gerarHash(senha: string) {
  const sal = randomBytes(16);
  const chave = await derivar(senha, sal, CUSTO);
  return ["scrypt", CUSTO.N, CUSTO.r, CUSTO.p, sal.toString("base64url"), chave.toString("base64url")].join("$");
}

// Conferir contra ele quando o login não existe faz a resposta demorar o mesmo tempo.
let hashFalso: Promise<string> | undefined;

export async function conferirSenha(senha: string, hash: string | null) {
  const usado = hash ?? (await (hashFalso ??= gerarHash(randomBytes(16).toString("hex"))));
  const [, N, r, p, sal, esperado] = usado.split("$");
  const chave = await derivar(senha, Buffer.from(sal, "base64url"), { ...CUSTO, N: +N, r: +r, p: +p });
  return timingSafeEqual(chave, Buffer.from(esperado, "base64url")) && hash !== null;
}

// Sem caracteres que se confundem (0/o, 1/l/i).
const LETRAS = "abcdefghjkmnpqrstuvwxyz23456789";

/** Quatro grupos de quatro, fáceis de ditar: "k7mf-x2qa-...". São 79 bits. */
export const gerarSenhaTemporaria = () =>
  Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => LETRAS[randomInt(LETRAS.length)]).join("")).join("-");
