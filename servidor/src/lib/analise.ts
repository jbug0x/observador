// Tudo o que a janela de análise mostra sobre as falhas de uma conta.
import type { Bd } from "@/db/conexao";
import type { Papel } from "@/db/schema";
import { dataHora, dia, diaHora } from "./datas";
import { listarEventos, tiposDoPapel } from "./eventos";
import { motivoDaFalha, origemDoLogin, viaDoLogin } from "./explicacoes";
import { contasDaOrigem, falhasDaConta, falhasPorIntervalo, loginsDaConta, temLogins } from "./falhas";
import { explicarMotivo, ler } from "./leitura";
import { pode } from "./papeis";
import { inicioDoPeriodo, type Periodo } from "./periodos";

const MAXIMO_TENTATIVAS = 5_000;
const NA_LINHA_DO_TEMPO = 200;
const LOGINS = 500;
const TROCAS_DE_SENHA = ["Troca da própria senha", "Senha redefinida"];

export async function analisarConta(bd: Bd, papel: Papel, conta: string, periodo: Periodo) {
  if (!pode(papel, "bloqueios")) return null;
  const filtro = { desde: inicioDoPeriodo(periodo), ate: new Date(), conta };
  const porHora = periodo === "24h";
  const [falhas, intervalos, recentes, certos, coletaLogins, alteracoes] = await Promise.all([
    falhasDaConta(bd, filtro, MAXIMO_TENTATIVAS),
    falhasPorIntervalo(bd, filtro, porHora ? "hour" : "day"),
    listarEventos(bd, { tipos: tiposDoPapel(papel), conta, desde: filtro.desde }, NA_LINHA_DO_TEMPO),
    loginsDaConta(bd, filtro, LOGINS),
    temLogins(bd, filtro),
    // Vazio para quem não vê a auditoria.
    listarEventos(bd, { tipos: tiposDoPapel(papel).filter((t) => t === "alteracoes"), conta }, 50),
  ]);

  const tentativas = falhas.map((f) => ({
    em: f.em.getTime(),
    motivo: motivoDaFalha(f.eventoId, f.codigo),
    via: viaDoLogin(f.eventoId, f.dados),
    origem: origemDoLogin(f),
    codigo: f.codigo,
    ip: f.ip,
    servidor: f.servidor,
  }));

  const logins = certos.map((l) => ({ em: l.em.getTime(), quando: dataHora(l.em), via: viaDoLogin(l.eventoId, l.dados), origem: origemDoLogin(l) }));

  type Grupo = { motivo: string; explicacao: string | null; codigo: string | null; via: string; origem: string | null; servidor: string; total: number; primeira: string; ultima: string };
  const grupos = new Map<string, Grupo>();
  // Da mais recente para a mais antiga: a primeira de cada grupo é a última que aconteceu.
  for (const t of tentativas) {
    const chave = [t.motivo, t.codigo, t.via, t.origem?.toLowerCase(), t.servidor].join("|");
    const quando = dataHora(new Date(t.em));
    const grupo = grupos.get(chave);
    if (grupo) {
      grupo.total++;
      grupo.primeira = quando;
    } else {
      const { motivo, codigo, via, origem, servidor } = t;
      grupos.set(chave, { motivo, explicacao: explicarMotivo(motivo), codigo, via, origem, servidor, total: 1, primeira: quando, ultima: quando });
    }
  }
  const emOrdem = [...grupos.values()].sort((a, b) => b.total - a.total);
  const principal = emOrdem[0] && tentativas.find((t) => t.origem === emOrdem[0].origem);
  const vizinhas = principal?.ip ? await contasDaOrigem(bd, { ...filtro, conta: undefined }, principal.ip) : [];
  const outras = vizinhas.filter((v) => v.conta.toLowerCase() !== conta.toLowerCase());
  const ultima = tentativas[0]?.em ?? 0;
  const troca = alteracoes.find((a) => TROCAS_DE_SENHA.includes(a.titulo) && a.em < ultima);

  const rotular = porHora ? diaHora : dia;
  return {
    conta: falhas[0]?.conta ?? conta,
    total: intervalos.reduce((soma, i) => soma + i.total, 0),
    primeira: tentativas.length > 0 ? dataHora(new Date(tentativas.at(-1)!.em)) : null,
    ultima: ultima ? dataHora(new Date(ultima)) : null,
    ultimoLogin: logins[0] ?? null,
    leitura: ler(tentativas, {
      outrasContas: outras.length,
      logins: coletaLogins ? logins : null,
      trocaDeSenha: troca ? `${troca.dia} às ${troca.hora}` : null,
    }),
    intervalos: intervalos.map((i) => ({ rotulo: rotular(i.inicio), total: i.total })),
    grupos: emOrdem,
    outras: { origem: principal?.ip ?? null, contas: outras },
    eventos: recentes,
    /** Só as mais recentes entram na linha do tempo. */
    cortada: recentes.length === NA_LINHA_DO_TEMPO,
  };
}
export type Analise = NonNullable<Awaited<ReturnType<typeof analisarConta>>>;
