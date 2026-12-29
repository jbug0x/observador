// Partições diárias de "eventos", sempre em UTC. Apagar um dia vencido é remover a tabela dele.
import { sql } from "drizzle-orm";
import type { Bd } from "@/db/conexao";

const DIA_MS = 24 * 60 * 60 * 1000;
/** Evita que dois processos criem ou removam partições ao mesmo tempo. */
const TRAVA = 7_301_001;

/** "2026-12-29" */
export const diaUtc = (data: Date) => data.toISOString().slice(0, 10);
const nomeDaParticao = (dia: string) => `eventos_${dia.replaceAll("-", "")}`;

export async function garantirParticoes(bd: Bd, dias: Iterable<string>) {
  const pedidos = [...new Set(dias)];
  if (!pedidos.length) return;
  const existentes = new Set((await listarParticoes(bd)).map((p) => p.dia));
  const faltam = pedidos.filter((dia) => !existentes.has(dia));
  if (!faltam.length) return;

  await bd.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${TRAVA})`);
    for (const dia of faltam) {
      const inicio = new Date(`${dia}T00:00:00Z`);
      const fim = new Date(inicio.getTime() + DIA_MS);
      // Nome e limites saem de datas já validadas, nunca de texto recebido.
      await tx.execute(
        sql.raw(
          `create table if not exists "${nomeDaParticao(diaUtc(inicio))}" partition of "eventos" ` +
            `for values from ('${inicio.toISOString()}') to ('${fim.toISOString()}')`,
        ),
      );
    }
  });
}

export async function listarParticoes(bd: Bd) {
  const linhas = await bd.execute<{ nome: string }>(sql`
    select c.relname as nome
    from pg_inherits i
    join pg_class c on c.oid = i.inhrelid
    where i.inhparent = 'eventos'::regclass
    order by c.relname`);
  return [...linhas].flatMap(({ nome }) => {
    const partes = /^eventos_(\d{4})(\d{2})(\d{2})$/.exec(nome);
    return partes ? [{ nome, dia: `${partes[1]}-${partes[2]}-${partes[3]}` }] : [];
  });
}

/** Remove os dias que venceram por inteiro. Devolve os dias removidos. */
export async function removerParticoesVencidas(bd: Bd, retencaoDias: number, agora = new Date()) {
  const corte = agora.getTime() - retencaoDias * DIA_MS;
  const vencidas = (await listarParticoes(bd)).filter(
    ({ dia }) => new Date(`${dia}T00:00:00Z`).getTime() + DIA_MS <= corte,
  );
  for (const { nome } of vencidas) {
    await bd.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(${TRAVA})`);
      await tx.execute(sql.raw(`drop table if exists "${nome}"`));
    });
  }
  return vencidas.map((p) => p.dia);
}
