// Zera o banco de teste "<banco>_teste" no Postgres do DATABASE_URL e aplica as migrações.
import "dotenv/config";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import type { TestProject } from "vitest/node";
import { criarBd } from "../../src/db/conexao";

declare module "vitest" {
  export interface ProvidedContext {
    urlBancoTeste: string;
  }
}

export default async function preparar(projeto: TestProject) {
  const base = process.env.DATABASE_URL;
  if (!base) throw new Error("DATABASE_URL não definida. Veja CONTRIBUTING.md.");
  const url = new URL(base);
  const nome = `${url.pathname.slice(1)}_teste`;
  url.pathname = `/${nome}`;

  const admin = postgres(base, { max: 1, onnotice: () => {} });
  const existe = await admin`select 1 from pg_database where datname = ${nome}`;
  if (!existe.length) await admin.unsafe(`create database "${nome}"`);
  await admin.end();

  const { bd, conexao } = criarBd(url.toString(), 1);
  await conexao.unsafe("drop schema if exists drizzle cascade; drop schema public cascade; create schema public;");
  await migrate(bd, { migrationsFolder: "./drizzle" });
  await conexao.end();
  projeto.provide("urlBancoTeste", url.toString());
}
