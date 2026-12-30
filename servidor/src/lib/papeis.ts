import type { Papel } from "@/db/schema";

/** O que cada parte do sistema exige. A tabela está em docs/arquitetura.md. */
export type Permissao = "painel" | "bloqueios" | "servidores" | "auditoria" | "exportar" | "registros" | "administrar";

const TECNICO: Permissao[] = ["painel", "bloqueios", "servidores"];
const AUDITOR: Permissao[] = [...TECNICO, "auditoria", "exportar", "registros"];

const PERMISSOES: Record<Papel, readonly Permissao[]> = {
  consulta: ["painel"],
  tecnico: TECNICO,
  auditor: AUDITOR,
  administrador: [...AUDITOR, "administrar"],
};

export const pode = (papel: Papel, permissao: Permissao) => PERMISSOES[papel].includes(permissao);

export const DESCRICAO_PAPEIS: Record<Papel, { rotulo: string; descricao: string }> = {
  administrador: { rotulo: "Administrador", descricao: "Vê tudo e cuida de usuários e configurações." },
  auditor: { rotulo: "Auditor", descricao: "Vê todos os eventos, exporta e confere os acessos." },
  tecnico: { rotulo: "Técnico", descricao: "Vê logins, falhas de senha, bloqueios e saúde dos servidores." },
  consulta: { rotulo: "Consulta", descricao: "Vê só os totais do painel, sem nomes." },
};
