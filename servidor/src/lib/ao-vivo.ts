// Tudo o que as telas ao vivo mostram, já pronto para exibir. A tela pergunta a cada segundo.
import { and, desc, eq, gte } from "drizzle-orm";
import type { Bd } from "@/db/conexao";
import { medicoes, type Papel } from "@/db/schema";
import { listarBloqueios } from "./bloqueios";
import { dataHora, dia, hora } from "./datas";
import { listarEventos, marcaDaLista, tiposDoPapel, type TipoDeEvento } from "./eventos";
import { motivoDaFalha } from "./explicacoes";
import { contasComFalhas, falhasPorIntervalo } from "./falhas";
import { lembrar } from "./lembrar";
import { pode } from "./papeis";
import { inicioDoPeriodo, lerPeriodo, type Periodo } from "./periodos";
import { lerPulsos, usoDaMemoria } from "./pulsos";
import { lerSituacao, resumirColeta, tomDoServidor, type SaudeMedida, type SituacaoDoServidor } from "./situacao";

const POR_PAGINA = 80;
const CONTAS = 6;
const ULTIMOS_BLOQUEIOS = 3;

/** Os períodos oferecidos nas telas ao vivo. */
export type PeriodoDaTela = Exclude<Periodo, "90d">;

export type FiltroAoVivo = { servidor: number | null; periodo: PeriodoDaTela; tipo: TipoDeEvento | null; q: string };

const TIPOS: readonly string[] = ["falhas", "logins", "bloqueios", "alteracoes", "sistema"];

export function lerFiltro(busca: Record<string, unknown>): FiltroAoVivo {
  const servidor = Number(busca.servidor);
  const periodo = lerPeriodo(busca.periodo, "24h");
  return {
    servidor: Number.isInteger(servidor) && servidor > 0 && servidor < 2 ** 31 ? servidor : null,
    periodo: periodo === "90d" ? "30d" : periodo,
    tipo: TIPOS.includes(String(busca.tipo)) ? (busca.tipo as TipoDeEvento) : null,
    q: typeof busca.q === "string" ? busca.q.trim().slice(0, 100) : "",
  };
}

export const situacaoRecente = (bd: Bd) => lembrar("situacao", 2_000, () => lerSituacao(bd, inicioDoPeriodo("7d")));

/** Uma medição por minuto, da última hora: vale enquanto o agente não manda pulsos. */
const ultimaHora = (bd: Bd, servidorId: number) =>
  lembrar(`hora-${servidorId}`, 15_000, async () => {
    const linhas = await bd
      .select({ saude: medicoes.saude })
      .from(medicoes)
      .where(and(eq(medicoes.servidorId, servidorId), gte(medicoes.recebidoEm, new Date(Date.now() - 60 * 60 * 1000))))
      .orderBy(desc(medicoes.recebidoEm))
      .limit(60);
    return linhas.reverse().map(({ saude }) => {
      const s = saude as SaudeMedida;
      return { cpu: s.cpu_percentual, memoria: usoDaMemoria(s.memoria_total_bytes, s.memoria_livre_bytes) };
    });
  });

async function descreverServidor(bd: Bd, s: SituacaoDoServidor) {
  const pulsos = lerPulsos(s.id);
  const pontos = pulsos.length > 0 ? pulsos : await ultimaHora(bd, s.id);
  return {
    id: s.id,
    nome: s.nome,
    tom: tomDoServidor(s),
    aoVivo: pulsos.length > 0,
    ultimoSinal: s.ultimoSinalEm && dataHora(s.ultimoSinalEm),
    problemas: [...s.falhasDeColeta, ...s.avisos],
    memoriaTotal: s.saude?.memoria_total_bytes ?? null,
    cpu: pontos.map((p) => p.cpu),
    memoria: pontos.map((p) => p.memoria),
  };
}
export type ServidorAoVivo = Awaited<ReturnType<typeof descreverServidor>>;

const resumir = (bd: Bd, periodo: Periodo, servidor: number | null) =>
  lembrar(`resumo-${periodo}-${servidor}`, periodo === "24h" ? 5_000 : 30_000, async () => {
    const filtro = { desde: inicioDoPeriodo(periodo), ate: new Date(), servidorId: servidor ?? undefined };
    const porHora = periodo === "24h";
    const [{ bloqueios, cortado }, intervalos, contas] = await Promise.all([
      listarBloqueios(bd, filtro),
      falhasPorIntervalo(bd, filtro, porHora ? "hour" : "day"),
      contasComFalhas(bd, filtro, CONTAS),
    ]);
    const rotular = porHora ? hora : dia;
    return {
      falhas: intervalos.reduce((soma, i) => soma + i.total, 0),
      intervalos: intervalos.map((i) => ({ rotulo: rotular(i.inicio), total: i.total })),
      contas: contas.map((c) => ({
        conta: c.conta,
        total: c.total,
        motivo: motivoDaFalha(c.eventoId, c.codigo),
        origem: c.origem,
        onde: c.onde,
      })),
      bloqueios: bloqueios.length,
      cortado,
      ultimos: bloqueios.slice(0, ULTIMOS_BLOQUEIOS).map((b) => ({
        conta: b.conta,
        quando: `${dia(b.inicio)} ${hora(b.inicio)}`,
        origem: b.maquina,
        onde: b.servidores.join(", "),
        liberada: Boolean(b.desbloqueio),
      })),
    };
  });

/** O que buscar quando a tela não usa tudo: "servidores" só mede; "log" também traz os eventos. */
export type Parte = "servidores" | "log";

/** O papel Consulta recebe só os totais: nomes de contas e de servidores nem saem daqui. */
export async function lerAoVivo(bd: Bd, papel: Papel, filtro: FiltroAoVivo, opcoes: { marca?: string; so?: Parte } = {}) {
  const situacao = await situacaoRecente(bd);
  const veServidores = pode(papel, "servidores");
  const permitidos = tiposDoPapel(papel);
  const tipos = filtro.tipo ? permitidos.filter((t) => t === filtro.tipo) : permitidos;
  const servidor = veServidores ? filtro.servidor : null;
  const [lista, resumo, eventos] = await Promise.all([
    veServidores ? Promise.all(situacao.map((s) => descreverServidor(bd, s))) : [],
    opcoes.so ? null : resumir(bd, filtro.periodo, servidor),
    opcoes.so === "servidores" ? [] : listarEventos(bd, { tipos, servidorId: servidor ?? undefined, texto: filtro.q }, POR_PAGINA),
  ]);
  const marca = marcaDaLista(eventos);
  return {
    coleta: resumirColeta(situacao),
    servidores: lista,
    resumo: resumo && (pode(papel, "bloqueios") ? resumo : { ...resumo, contas: [], ultimos: [] }),
    marca,
    /** null: nada mudou desde a marca enviada pela tela. */
    eventos: marca === opcoes.marca ? null : eventos,
  };
}
export type DadosAoVivo = Awaited<ReturnType<typeof lerAoVivo>>;

export async function lerMaisAntigos(bd: Bd, papel: Papel, filtro: FiltroAoVivo, antes: number) {
  const permitidos = tiposDoPapel(papel);
  const tipos = filtro.tipo ? permitidos.filter((t) => t === filtro.tipo) : permitidos;
  return listarEventos(bd, { tipos, servidorId: filtro.servidor ?? undefined, texto: filtro.q, antes }, POR_PAGINA);
}
