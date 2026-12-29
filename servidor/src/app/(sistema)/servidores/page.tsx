import type { Metadata } from "next";
import { Numero, Ponto, Rotulo, Titulo } from "@/components/ui";
import { obterBd } from "@/db";
import { exigir } from "@/lib/auth";
import { dataHora } from "@/lib/datas";
import { inicioDoPeriodo } from "@/lib/periodos";
import { DISCO_BAIXO, lerSituacao, resumirColeta, tomDoServidor, type CanalMedido, type SituacaoDoServidor } from "@/lib/situacao";

export const metadata: Metadata = { title: "Servidores" };

const TRACOS = 25;
const ORDEM = { falha: 0, alerta: 1, ok: 2 };
const TEXTO = { falha: "Problema na coleta", alerta: "Merece atenção", ok: "Enviando normalmente" };

const gb = (bytes: number) => `${(bytes / 1024 ** 3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} GB`;
const porcento = (parte: number, todo: number) => (todo > 0 ? Math.round((parte / todo) * 100) : 0);

function Medida({ rotulo, valor, detalhe, alerta }: { rotulo: string; valor: number | null; detalhe?: string; alerta?: boolean }) {
  const acesos = valor === null ? 0 : Math.max(1, Math.round((valor / 100) * TRACOS));
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Rotulo>{rotulo}</Rotulo>
      {valor === null ? <p className="text-2xl leading-9 font-light">Não medido</p> : <Numero valor={valor} unidade="% em uso" pequeno />}
      <div aria-hidden="true" className="flex h-4 gap-0.75">
        {Array.from({ length: TRACOS }, (_, i) => (
          <span key={i} className={`flex-1 rounded-xs ${i >= acesos ? "bg-linha" : alerta ? "bg-alerta" : "bg-ok"}`} />
        ))}
      </div>
      {detalhe && <span className="text-sm text-suave">{detalhe}</span>}
    </div>
  );
}

function descreverLog(c: CanalMedido) {
  if (c.maximo_bytes > 0) return `${porcento(c.tamanho_bytes, c.maximo_bytes)}% ocupado, modo ${c.modo}`;
  return c.erro ? "sem leitura" : "lido; o Windows não informa a ocupação ao agente";
}

function Servidor({ s }: { s: SituacaoDoServidor }) {
  const { saude } = s;
  const tom = tomDoServidor(s);
  const semConsulta = saude?.servicos.filter((v) => v.estado === "desconhecido").map((v) => v.nome) ?? [];
  const emExecucao = saude?.servicos.filter((v) => v.estado === "em_execucao").length ?? 0;
  const [memoria, livre] = [saude?.memoria_total_bytes ?? null, saude?.memoria_livre_bytes ?? null];
  return (
    <section className="flex flex-col gap-5 rounded-xl bg-cartao p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <Ponto tom={tom} />
          <h2 className="text-2xl font-normal tracking-tight break-all">{s.nome}</h2>
          <span className="text-sm">{s.ultimoSinalEm ? TEXTO[tom] : "Aguardando o primeiro sinal"}</span>
        </div>
        {s.versao && (
          <Rotulo>
            Agente {s.versao} · {s.perfil}
          </Rotulo>
        )}
      </div>
      {s.falhasDeColeta.length > 0 && (
        <ul className="list-disc space-y-1 rounded-lg bg-fundo-falha py-3 pr-4 pl-8 text-falha">
          {s.falhasDeColeta.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      {s.avisos.length > 0 && (
        <ul className="list-disc space-y-1 rounded-lg bg-fundo-alerta py-3 pr-4 pl-8 text-alerta">
          {s.avisos.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      {saude && (
        <>
          <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 xl:grid-cols-3">
            <Medida rotulo="Processador" valor={saude.cpu_percentual === null ? null : Math.round(saude.cpu_percentual)} />
            <Medida
              rotulo="Memória"
              valor={memoria === null || livre === null ? null : porcento(memoria - livre, memoria)}
              detalhe={memoria === null || livre === null ? undefined : `${gb(livre)} livres de ${gb(memoria)}`}
            />
            {saude.discos.map((d) => (
              <Medida
                key={d.nome}
                rotulo={`Disco ${d.nome}`}
                valor={porcento(d.total_bytes - d.livre_bytes, d.total_bytes)}
                detalhe={`${gb(d.livre_bytes)} livres de ${gb(d.total_bytes)}`}
                alerta={d.total_bytes > 0 && d.livre_bytes / d.total_bytes < DISCO_BAIXO}
              />
            ))}
          </div>
          <dl className="grid text-sm sm:grid-cols-[9rem_1fr] [&_dd]:pb-3 sm:[&_dd]:border-t sm:[&_dd]:border-linha sm:[&_dd]:pt-3 [&_dt]:border-t [&_dt]:border-linha [&_dt]:pt-3 [&_dt]:text-suave">
            <dt>Último sinal</dt>
            <dd>{s.ultimoSinalEm && dataHora(s.ultimoSinalEm)}</dd>
            <dt>Logs do Windows</dt>
            <dd>
              {s.canais.map((c) => (
                <span key={c.canal} className="block">
                  {c.canal}: {descreverLog(c)}
                </span>
              ))}
            </dd>
            {saude.servicos.length > 0 && (
              <>
                <dt>Serviços</dt>
                <dd>
                  {emExecucao} em execução
                  {semConsulta.length > 0 && `. Sem permissão para consultar: ${semConsulta.join(", ")}`}
                </dd>
              </>
            )}
          </dl>
        </>
      )}
    </section>
  );
}

export default async function PaginaServidores() {
  await exigir("servidores");
  const situacao = await lerSituacao(obterBd(), inicioDoPeriodo("7d"));
  const emOrdem = situacao.toSorted((a, b) => ORDEM[tomDoServidor(a)] - ORDEM[tomDoServidor(b)]);
  return (
    <>
      <Titulo estado={resumirColeta(situacao)} descricao="O que cada agente informou no último sinal, e os eventos perdidos nos últimos 7 dias.">
        Servidores
      </Titulo>
      <div className="flex flex-col gap-3">
        {emOrdem.map((s) => (
          <Servidor key={s.id} s={s} />
        ))}
      </div>
    </>
  );
}
