import { promisify } from "node:util";
import { gunzip } from "node:zlib";

const descomprimir = promisify(gunzip);

export const MAXIMO_RECEBIDO = 2 * 1024 * 1024;
export const MAXIMO_DESCOMPRIMIDO = 16 * 1024 * 1024;

export class ErroDeCorpo extends Error {
  constructor(
    readonly status: 400 | 413 | 415,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

/** Lê JSON, com ou sem gzip, sem confiar no tamanho declarado. */
export async function lerJson(req: Request): Promise<unknown> {
  const codificacao = req.headers.get("content-encoding")?.toLowerCase() ?? "identity";
  if (codificacao !== "gzip" && codificacao !== "identity") {
    throw new ErroDeCorpo(415, "Use gzip ou envie sem compressão.");
  }

  const partes: Uint8Array[] = [];
  let recebido = 0;
  const leitor = req.body?.getReader();
  while (leitor) {
    const { done, value: parte } = await leitor.read();
    if (done) break;
    recebido += parte.byteLength;
    if (recebido > MAXIMO_RECEBIDO) {
      await leitor.cancel();
      throw new ErroDeCorpo(413, "Mensagem grande demais.");
    }
    partes.push(parte);
  }

  let conteudo: Buffer = Buffer.concat(partes);
  if (codificacao === "gzip") {
    try {
      conteudo = await descomprimir(conteudo, { maxOutputLength: MAXIMO_DESCOMPRIMIDO });
    } catch (erro) {
      if ((erro as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE") {
        throw new ErroDeCorpo(413, "Mensagem grande demais.");
      }
      throw new ErroDeCorpo(400, "Compressão inválida.");
    }
  }

  try {
    return JSON.parse(conteudo.toString("utf8"));
  } catch {
    throw new ErroDeCorpo(400, "JSON inválido.");
  }
}
