import type { Metadata } from "next";
import Link from "next/link";
import { Filtros } from "@/components/logs/filtros";
import { Resultados } from "@/components/logs/resultados";
import { Formulario } from "@/components/formulario";
import { Janela } from "@/components/janela";
import { BOTAO_DISCRETO, Campo, Entrada, Titulo } from "@/components/ui";
import { obterBd } from "@/db";
import { situacaoRecente } from "@/lib/ao-vivo";
import { exigir } from "@/lib/auth";
import { escreverFiltro, lerFiltroDoLog, paraConsulta } from "@/lib/busca";
import { contarEventos, listarEventos, tiposDoPapel } from "@/lib/eventos";
import { MAXIMO_EXPORTADO } from "@/lib/exportar";
import { listarFiltros } from "@/lib/filtros-salvos";
import { pode } from "@/lib/papeis";
import { acaoApagarFiltro, acaoSalvarFiltro } from "./acoes";

export const metadata: Metadata = { title: "Logs" };

const POR_PAGINA = 100;
const CONTAR_ATE = 10_000;
const numero = (n: number) => n.toLocaleString("pt-BR");

type Busca = Promise<Record<string, string | string[] | undefined>>;

export default async function PaginaLogs({ searchParams }: { searchParams: Busca }) {
  const usuario = await exigir("bloqueios");
  const busca = new URLSearchParams(Object.entries(await searchParams).flatMap(([nome, valor]) => [valor ?? []].flat().map((v) => [nome, v])));
  const filtro = lerFiltroDoLog(busca);
  const consulta = escreverFiltro(filtro);
  const tipos = tiposDoPapel(usuario.papel);
  const pedido = paraConsulta(filtro, tipos);
  const bd = obterBd();
  const [eventos, total, situacao, salvos] = await Promise.all([
    listarEventos(bd, pedido, POR_PAGINA),
    contarEventos(bd, pedido, CONTAR_ATE + 1),
    situacaoRecente(bd),
    listarFiltros(bd, usuario.id),
  ]);
  return (
    <>
      <Titulo descricao="Procure em tudo o que foi coletado. O filtro fica no endereço da página: dá para salvar ou mandar para alguém da equipe.">Logs</Titulo>

      {salvos.length > 0 && (
        <section aria-label="Filtros salvos" className="mb-4">
          <ul className="flex flex-wrap gap-2">
            {salvos.map((s) => (
              <li key={s.id} className={`flex items-center rounded-full border ${s.consulta === consulta ? "border-ok bg-ok text-sobre-ok" : "border-controle"}`}>
                <Link href={`/logs?${s.consulta}`} aria-current={s.consulta === consulta ? "true" : undefined} className="flex min-h-10 items-center rounded-l-full pr-1 pl-4 text-sm underline-offset-4 hover:underline">
                  {s.nome}
                </Link>
                <form action={acaoApagarFiltro}>
                  <input type="hidden" name="id" value={s.id} />
                  <button aria-label={`Apagar o filtro ${s.nome}`} title="Apagar" className="min-h-10 rounded-r-full pr-3.5 pl-2 text-lg leading-none">
                    ×
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Filtros key={consulta} filtro={filtro} tipos={tipos} servidores={situacao.map(({ id, nome }) => ({ id, nome }))} />

      <div className="mt-6 mb-3 flex flex-wrap items-center gap-3">
        <p role="status" className="mr-auto text-lg font-medium">
          {total > CONTAR_ATE ? `Mais de ${numero(CONTAR_ATE)} eventos` : total === 1 ? "1 evento" : `${numero(total)} eventos`}
        </p>
        <Janela botao="Salvar filtro" titulo="Salvar este filtro" discreto>
          <Formulario acao={acaoSalvarFiltro} botao="Salvar">
            <input type="hidden" name="consulta" value={consulta} />
            <Campo rotulo="Nome" ajuda="Só você vê os seus filtros. Um nome repetido substitui o anterior.">
              <Entrada name="nome" required maxLength={60} placeholder="Falhas da semana" autoComplete="off" />
            </Campo>
          </Formulario>
        </Janela>
        {pode(usuario.papel, "exportar") && total > 0 && (
          <a href={`/api/logs/exportar?${consulta}`} className={`${BOTAO_DISCRETO} inline-flex items-center`} title={`Planilha CSV com até ${numero(MAXIMO_EXPORTADO)} eventos, dos mais recentes`}>
            Exportar planilha
          </a>
        )}
      </div>

      <Resultados key={`r-${consulta}`} consulta={consulta} filtro={filtro} iniciais={eventos} temMais={eventos.length < total} />
    </>
  );
}
