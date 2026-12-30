// O que se ajusta pela tela. O que depende da instalação (endereço, banco, AD) fica no .env.
import { z } from "zod";
import type { Bd, BdOuTransacao } from "@/db/conexao";
import { configuracoes } from "@/db/schema";
import { ErroDeUso, validar } from "./erros";
import { registrar, type Autor } from "./registros";

export async function lerConfiguracoes(bd: BdOuTransacao) {
  const [linha] = await bd.select().from(configuracoes);
  if (!linha) throw new Error("Tabela configuracoes vazia: rode as migrações.");
  return linha;
}

/** Os limites de cada número. O banco confere os mesmos. */
export const LIMITES = {
  retencaoDias: { rotulo: "Guardar eventos por", unidade: "dias", min: 1, max: 3650 },
  semSinalMinutos: { rotulo: "Avisar agente sem sinal após", unidade: "minutos", min: 2, max: 1440 },
  discoLivreMinimo: { rotulo: "Avisar disco com menos de", unidade: "% livre", min: 1, max: 50 },
  sessaoHoras: { rotulo: "Duração da sessão", unidade: "horas", min: 1, max: 24 },
} as const;
export type CampoNumerico = keyof typeof LIMITES;
const CAMPOS = Object.keys(LIMITES) as CampoNumerico[];

const inteiro = (campo: CampoNumerico) => {
  const { rotulo, unidade, min, max } = LIMITES[campo];
  const erro = `${rotulo}: use um número inteiro de ${min} a ${max} (${unidade}).`;
  return z.coerce.number(erro).int(erro).min(min, erro).max(max, erro);
};
const esquema = z.object({
  nomeOrganizacao: z.string().trim().max(60, "Use até 60 caracteres no nome da organização."),
  retencaoDias: inteiro("retencaoDias"),
  semSinalMinutos: inteiro("semSinalMinutos"),
  discoLivreMinimo: inteiro("discoLivreMinimo"),
  sessaoHoras: inteiro("sessaoHoras"),
});

/** Guardar por menos tempo apaga eventos, então precisa de confirmação. */
export async function alterarConfiguracoes(bd: Bd, autor: Autor, dados: unknown, confirmouApagar: boolean) {
  const novo = validar(esquema, dados);
  return bd.transaction(async (tx) => {
    const [atual] = await tx.select().from(configuracoes).for("update");
    if (novo.retencaoDias < atual.retencaoDias && !confirmouApagar) {
      throw new ErroDeUso(`Guardar por ${novo.retencaoDias} dias apaga de vez os eventos mais antigos que isso. Marque a confirmação para continuar.`);
    }
    const mudancas: Record<string, string> = {};
    if (novo.nomeOrganizacao !== atual.nomeOrganizacao) mudancas["organização"] = novo.nomeOrganizacao || "vazio";
    for (const campo of CAMPOS) {
      if (novo[campo] !== atual[campo]) mudancas[LIMITES[campo].rotulo.toLowerCase()] = `de ${atual[campo]} para ${novo[campo]} ${LIMITES[campo].unidade}`;
    }
    if (Object.keys(mudancas).length === 0) return false;
    await tx.update(configuracoes).set(novo);
    await registrar(tx, autor, "configuracoes_alteradas", mudancas);
    return true;
  });
}
