// Formato das mensagens do agente. Descrito em docs/protocolo.md.
import { z } from "zod";

export const MAXIMO_EVENTOS = 500;
const MAXIMO_CAMPOS = 60;
const MAXIMO_VALOR = 4000;

/** O Postgres recusa o caractere nulo e pares UTF-16 quebrados. */
export const limparTexto = (texto: string) => texto.replaceAll("\0", "").toWellFormed();

const texto = (maximo: number) => z.string().transform(limparTexto).pipe(z.string().min(1).max(maximo));
const instante = z.iso.datetime({ offset: true }).transform((valor) => new Date(valor));

// Corta em vez de recusar: um valor longo não pode fazer o evento se perder.
const dados = z.record(z.string(), z.string()).transform((campos) =>
  Object.fromEntries(
    Object.entries(campos)
      .slice(0, MAXIMO_CAMPOS)
      .map(([nome, valor]) => [limparTexto(nome).slice(0, 100), limparTexto(valor.slice(0, MAXIMO_VALOR))]),
  ),
);

export const esquemaEvento = z.object({
  canal: texto(200),
  provedor: texto(200),
  id: z.int().min(0).max(65535),
  registro: z.int().min(0),
  ocorrido_em: instante,
  dados,
});

/** Os eventos são validados um a um, para um defeituoso não barrar os outros. */
export const esquemaLote = z.object({ eventos: z.array(z.unknown()).max(MAXIMO_EVENTOS) });

const bytes = z.number().min(0);

export const esquemaPulso = z.object({
  cpu_percentual: z.number().min(0).max(100).nullable(),
  memoria_total_bytes: bytes.nullable(),
  memoria_livre_bytes: bytes.nullable(),
});

export const esquemaSinal = z.object({
  versao: texto(50),
  perfil: texto(50),
  canais: z
    .array(
      z.object({
        canal: texto(200),
        /** "circular", "retain", "autobackup" ou "desconhecido". */
        modo: texto(20),
        tamanho_bytes: bytes,
        maximo_bytes: bytes,
        /** Último registro confirmado pelo servidor e último existente no log. */
        registro_enviado: z.int().min(0).nullable(),
        registro_ultimo: z.int().min(0).nullable(),
        /** Por que o agente não consegue ler o canal, se for o caso. */
        erro: texto(500).nullable().default(null),
      }),
    )
    .max(20),
  saude: z.object({
    cpu_percentual: z.number().min(0).max(100).nullable(),
    memoria_total_bytes: bytes.nullable(),
    memoria_livre_bytes: bytes.nullable(),
    discos: z.array(z.object({ nome: texto(100), total_bytes: bytes, livre_bytes: bytes })).max(50),
    servicos: z.array(z.object({ nome: texto(256), estado: texto(50) })).max(100),
  }),
  lacunas: z
    .array(
      z
        .object({ canal: texto(200), inicio: instante, fim: instante })
        .refine((l) => l.inicio <= l.fim, "O início deve vir antes do fim."),
    )
    .max(100)
    .default([]),
});
