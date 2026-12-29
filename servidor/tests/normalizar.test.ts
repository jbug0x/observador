import { expect, test } from "vitest";
import { normalizar } from "@/lib/normalizar";

test("4740 lê a máquina de origem em TargetDomainName", () => {
  const r = normalizar("Security", 4740, {
    TargetUserName: "maria.teste",
    TargetDomainName: "PC-001",
    TargetSid: "S-1-5-21-1-2-3-1104",
    SubjectUserName: "DC01$",
    SubjectUserSid: "S-1-5-18",
  });
  expect(r).toMatchObject({ alvoNome: "maria.teste", maquina: "PC-001", autorNome: "DC01$" });
});

test("nos demais eventos TargetDomainName não é máquina", () => {
  expect(normalizar("Security", 4720, { TargetDomainName: "EXEMPLO" }).maquina).toBeNull();
});

test("4771 limpa o IPv4 mapeado em IPv6 e padroniza o código", () => {
  const r = normalizar("Security", 4771, { IpAddress: "::ffff:192.0.2.10", Status: "0x18" });
  expect(r).toMatchObject({ ip: "192.0.2.10", codigo: "0x18" });
});

test("4625 usa SubStatus, e Status quando ele é zero", () => {
  expect(normalizar("Security", 4625, { Status: "0xC000006D", SubStatus: "0xC000006A" }).codigo).toBe("0xc000006a");
  expect(normalizar("Security", 4625, { Status: "0xC0000234", SubStatus: "0x0" }).codigo).toBe("0xc0000234");
});

test("traços e SID nulo viram vazio", () => {
  const r = normalizar("Security", 4625, { WorkstationName: "-", IpAddress: "-", TargetUserSid: "S-1-0-0" });
  expect(r).toMatchObject({ maquina: null, ip: null, alvoSid: null });
});
