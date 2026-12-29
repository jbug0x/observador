import { expect, test } from "vitest";
import { duracao, ler, lerRitmo, type Tentativa } from "@/lib/leitura";

const MIN = 60_000;
const inicio = Date.UTC(2026, 0, 15, 12);
/** Um programa que tenta em dobro agora, 1 minuto e 5 minutos depois, e recomeça uma hora mais tarde. */
const programa = [0, 1, 2, 3].flatMap((h) => [0, 1, 6].flatMap((m) => [0, 18].map((ms) => inicio + h * (63 * MIN + 7_000 * h) + m * MIN + h * 300 + ms)));
const tentativas = (horarios: number[], extra: Partial<Tentativa> = {}) =>
  horarios.map((em) => ({ em, motivo: "Senha errada", via: "Kerberos", origem: "192.0.2.21", ...extra }));
const nada = { outrasContas: 0, trocaDeSenha: null };

test("reconhece o ritmo de um programa", () => {
  const ritmo = lerRitmo(programa);
  expect(ritmo).toMatchObject({ momentos: 12, emGrupo: true });
  expect(ritmo.intervalos.map(duracao)).toEqual(["1 min", "5 min"]);
});

test("pessoa digitando, tráfego intenso e poucos dados não viram ritmo", () => {
  const vazio = { emGrupo: false, intervalos: [] };
  expect(lerRitmo([])).toMatchObject(vazio);
  expect(lerRitmo([0, 6_000, 14_000, 25_000, 31_000, 38_000].map((d) => inicio + d))).toMatchObject(vazio);
  let em = inicio;
  // Intervalos variados, entre 20 segundos e 10 minutos.
  const variados = Array.from({ length: 300 }, (_, i) => (em += 20_000 + ((i * 7919) % 580) * 1000));
  expect(lerRitmo(variados)).toMatchObject(vazio);
});

test("senha antiga em um sistema ligado por LDAP não culpa o computador da pessoa", () => {
  const leitura = ler(tentativas(programa, { via: "LDAP (sistema ligado ao AD)", origem: "192.0.2.50" }), { outrasContas: 3, trocaDeSenha: "10/01 às 08:00:00" })!;
  expect(leitura.titulo).toMatch(/senha antiga/);
  expect(leitura.sinais.join(" ")).toMatch(/não o computador da pessoa.*Outras 3 contas.*trocada em 10\/01/);
  expect(leitura.conferir.join(" ")).toMatch(/qual sistema roda em 192\.0\.2\.50.*testando senhas/);
});

test("poucas tentativas parecem erro de digitação, e outros motivos não falam em senha", () => {
  expect(ler([], nada)).toBeNull();
  expect(ler(tentativas([inicio, inicio + 8_000]), nada)!.titulo).toMatch(/erro de digitação/);
  const desativada = ler(tentativas(programa, { motivo: "Conta desativada", origem: null }), nada)!;
  expect(desativada.titulo).toBe("Parece um programa tentando sozinho, e não uma pessoa");
  expect(desativada.sinais.join(" ")).toMatch(/não informou de onde/);
  expect(JSON.stringify(desativada)).not.toMatch(/senha antiga/);
});

test("durações em linguagem comum", () => {
  expect([5_000, 5 * MIN, 60 * MIN, 64 * MIN, 25 * 60 * MIN, 72 * 60 * MIN].map(duracao)).toEqual(["5 s", "5 min", "1 h", "1 h 4 min", "1 dia", "3 dias"]);
});
