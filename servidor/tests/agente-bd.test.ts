import { gzipSync } from "node:zlib";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, expect, inject, test } from "vitest";
import { criarBd } from "@/db/conexao";
import { configuracoes, eventos, lacunas, medicoes, servidores } from "@/db/schema";
import { receberEventos, receberSinal } from "@/lib/agente";
import { MAXIMO_DESCOMPRIMIDO, MAXIMO_RECEBIDO } from "@/lib/corpo";
import { fazerManutencao } from "@/lib/manutencao";
import { diaUtc, garantirParticoes, listarParticoes } from "@/lib/particoes";
import { criarServidor } from "@/lib/servidores";

const { bd, conexao } = criarBd(inject("urlBancoTeste"));
afterAll(() => conexao.end());

const DIA_MS = 24 * 60 * 60 * 1000;
const haDias = (dias: number) => new Date(Date.now() - dias * DIA_MS);

let token: string;
let servidorId: number;

beforeEach(async () => {
  await conexao`truncate eventos, medicoes, lacunas, servidores`;
  await bd.update(configuracoes).set({ retencaoDias: 90 });
  ({ token, id: servidorId } = await criarServidor(bd, "DC01"));
});

const evento = (registro: number, extra: object = {}) => ({
  canal: "Security",
  provedor: "Microsoft-Windows-Security-Auditing",
  id: 4740,
  registro,
  ocorrido_em: new Date(Date.now() - 60_000).toISOString(),
  dados: { TargetUserName: "maria.teste", TargetDomainName: "PC-001", TargetSid: "S-1-5-21-1-2-3-1104" },
  ...extra,
});

function pedido(corpo: BodyInit, cabecalhos: Record<string, string> = {}) {
  return new Request("http://teste/", {
    method: "POST",
    body: corpo,
    headers: { authorization: `Bearer ${token}`, ...cabecalhos },
  });
}
const enviar = (lista: unknown[]) => receberEventos(bd, pedido(JSON.stringify({ eventos: lista })));

test("grava eventos comprimidos e extrai os campos de busca", async () => {
  const corpo = gzipSync(JSON.stringify({ eventos: [evento(1), evento(2)] }));
  const r = await receberEventos(bd, pedido(corpo, { "content-encoding": "gzip" }));
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({ gravados: 2, repetidos: 0, rejeitados: [] });
  const [linha] = await bd.select().from(eventos).where(eq(eventos.registro, 1));
  expect(linha).toMatchObject({ servidorId, alvoNome: "maria.teste", maquina: "PC-001" });
});

test("reenviar o lote não duplica", async () => {
  const lote = [evento(1), evento(2)];
  await enviar(lote);
  expect(await (await enviar([...lote, evento(3)])).json()).toMatchObject({ gravados: 1, repetidos: 2 });
  expect(await bd.$count(eventos)).toBe(3);
});

test("o mesmo registro em outro servidor é outro evento", async () => {
  await enviar([evento(1)]);
  ({ token } = await criarServidor(bd, "DC02"));
  await enviar([evento(1)]);
  expect(await bd.$count(eventos)).toBe(2);
});

test("um evento defeituoso não barra os outros", async () => {
  const r = await enviar([
    { canal: "Security" },
    evento(1),
    evento(2, { ocorrido_em: haDias(91).toISOString() }),
    evento(3, { ocorrido_em: haDias(-3).toISOString() }),
  ]);
  expect(await r.json()).toEqual({
    gravados: 1,
    repetidos: 0,
    rejeitados: [
      { posicao: 0, motivo: "formato" },
      { posicao: 2, motivo: "vencido" },
      { posicao: 3, motivo: "futuro" },
    ],
  });
});

test("aceita textos que o Postgres recusaria e corta os longos", async () => {
  const dados = { TargetUserName: "a\0b\ud800", ServiceName: "x".repeat(10_000), Aspas: "'; drop table eventos; --" };
  expect(await (await enviar([evento(1, { dados })])).json()).toMatchObject({ gravados: 1 });
  const [linha] = await bd.select().from(eventos);
  expect(linha.alvoNome).toBe("ab\ufffd");
  expect(linha.dados.ServiceName).toHaveLength(4000);
  expect(linha.dados.Aspas).toBe(dados.Aspas);
});

test("lotes simultâneos em dias novos não falham", async () => {
  const lotes = Array.from({ length: 8 }, (_, i) =>
    enviar([10, 11, 12, 13].map((d) => evento(i * 100 + d, { ocorrido_em: haDias(d).toISOString() }))),
  );
  expect((await Promise.all(lotes)).map((r) => r.status)).toEqual(Array(8).fill(200));
  expect(await bd.$count(eventos)).toBe(32);
});

test("recusa sem token, com token errado ou revogado", async () => {
  const corpo = JSON.stringify({ eventos: [evento(1)] });
  expect((await receberEventos(bd, pedido(corpo, { authorization: "" }))).status).toBe(401);
  expect((await receberEventos(bd, pedido(corpo, { authorization: `Bearer obs_${"a".repeat(43)}` }))).status).toBe(401);
  await bd.update(servidores).set({ ativo: false });
  expect((await receberEventos(bd, pedido(corpo))).status).toBe(401);
  expect(await bd.$count(eventos)).toBe(0);
});

test("o banco não guarda o token", async () => {
  const [linha] = await bd.select().from(servidores);
  expect(JSON.stringify(linha)).not.toContain(token);
});

test("recusa corpo inválido ou grande demais", async () => {
  const gzip = { "content-encoding": "gzip" };
  expect((await receberEventos(bd, pedido("{"))).status).toBe(400);
  expect((await receberEventos(bd, pedido("não é gzip", gzip))).status).toBe(400);
  expect((await receberEventos(bd, pedido("{}", { "content-encoding": "br" }))).status).toBe(415);
  expect((await receberEventos(bd, pedido(Buffer.alloc(MAXIMO_RECEBIDO + 1)))).status).toBe(413);
  // Pequeno na rede, enorme ao descomprimir.
  expect((await receberEventos(bd, pedido(gzipSync(Buffer.alloc(MAXIMO_DESCOMPRIMIDO + 1)), gzip))).status).toBe(413);
  expect((await enviar(Array(501).fill(evento(1)))).status).toBe(400);
});

const sinal = {
  versao: "0.1.0",
  perfil: "controlador-de-dominio",
  canais: [
    {
      canal: "Security",
      modo: "circular",
      tamanho_bytes: 10,
      maximo_bytes: 100,
      registro_enviado: 5,
      registro_ultimo: 6,
      erro: "Acesso negado.",
    },
  ],
  saude: {
    cpu_percentual: 12.5,
    memoria_total_bytes: 100,
    memoria_livre_bytes: 40,
    discos: [{ nome: "C:", total_bytes: 100, livre_bytes: 50 }],
    servicos: [{ nome: "NTDS", estado: "em_execucao" }],
  },
  lacunas: [{ canal: "Security", inicio: "2026-12-01T00:00:00Z", fim: "2026-12-02T00:00:00Z" }],
};

test("o sinal atualiza o servidor e não repete lacunas", async () => {
  for (let i = 0; i < 2; i++) {
    expect((await receberSinal(bd, pedido(JSON.stringify(sinal)))).status).toBe(200);
  }
  const [servidor] = await bd.select().from(servidores);
  expect(servidor).toMatchObject({ versaoAgente: "0.1.0", perfil: "controlador-de-dominio" });
  expect(servidor.ultimoSinalEm).not.toBeNull();
  const [medicao] = await bd.select().from(medicoes);
  expect(medicao.canais).toEqual(sinal.canais);
  expect(await bd.$count(lacunas)).toBe(1);
  expect((await receberSinal(bd, pedido("{}"))).status).toBe(400);
});

test("a manutenção apaga só o que venceu e prepara os próximos dias", async () => {
  await enviar([evento(1, { ocorrido_em: haDias(20).toISOString() }), evento(2)]);
  await bd.update(configuracoes).set({ retencaoDias: 10 });
  const { removidas } = await fazerManutencao(bd);
  expect(removidas).toContain(diaUtc(haDias(20)));
  const restantes = await bd.select({ registro: eventos.registro }).from(eventos);
  expect(restantes).toEqual([{ registro: 2 }]);
  const dias = (await listarParticoes(bd)).map((p) => p.dia);
  expect(dias).toContain(diaUtc(haDias(-2)));
});

test("a partição do dia exato do corte é mantida", async () => {
  const agora = new Date("2026-06-20T12:00:00Z");
  await garantirParticoes(bd, ["2026-06-09", "2026-06-10"]);
  await bd.update(configuracoes).set({ retencaoDias: 10 });
  const { removidas } = await fazerManutencao(bd, agora);
  expect(removidas).toContain("2026-06-09");
  expect(removidas).not.toContain("2026-06-10");
});
