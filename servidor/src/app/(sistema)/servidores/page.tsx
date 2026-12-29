import type { Metadata } from "next";
import { Titulo } from "@/components/ui";
import { obterBd } from "@/db";
import { exigir } from "@/lib/auth";
import { dataHora } from "@/lib/datas";
import { inicioDoPeriodo } from "@/lib/periodos";
import { lerSituacao, type SituacaoDoServidor } from "@/lib/situacao";

export const metadata: Metadata = { title: "Servidores" };

const gb = (bytes: number) => `${(bytes / 1024 ** 3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} GB`;
const porcento = (parte: number, todo: number) => `${todo > 0 ? Math.round((parte / todo) * 100) : 0}%`;

function Servidor({ s }: { s: SituacaoDoServidor }) {
  const { saude } = s;
  return (
    <section className="mb-6 rounded-md border border-slate-300 bg-white p-5">
      <h2 className="text-lg font-semibold">{s.nome}</h2>
      <p className="text-slate-600">
        {s.ultimoSinalEm ? `Último sinal em ${dataHora(s.ultimoSinalEm)}` : "Aguardando o primeiro sinal"}
        {s.versao && `, agente ${s.versao}, perfil ${s.perfil}`}
      </p>
      {s.falhasDeColeta.length + s.avisos.length === 0 ? (
        <p className="mt-3 text-teal-900">Enviando normalmente, sem avisos.</p>
      ) : (
        <ul className="mt-3 list-disc space-y-1 pl-5">
          {s.falhasDeColeta.map((t) => (
            <li key={t} className="font-medium text-red-800">
              {t}
            </li>
          ))}
          {s.avisos.map((t) => (
            <li key={t} className="text-amber-900">
              {t}
            </li>
          ))}
        </ul>
      )}
      {saude && (
        <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[10rem_1fr] [&_dt]:text-slate-600">
          <dt>Processador</dt>
          <dd>{saude.cpu_percentual === null ? "Não medido" : `${Math.round(saude.cpu_percentual)}% em uso`}</dd>
          <dt>Memória</dt>
          <dd>
            {saude.memoria_total_bytes === null || saude.memoria_livre_bytes === null
              ? "Não medida"
              : `${gb(saude.memoria_livre_bytes)} livres de ${gb(saude.memoria_total_bytes)}`}
          </dd>
          <dt>Discos</dt>
          <dd>
            {saude.discos.map((d) => `${d.nome} ${gb(d.livre_bytes)} livres (${porcento(d.livre_bytes, d.total_bytes)})`).join(", ") ||
              "Nenhum informado"}
          </dd>
          <dt>Logs do Windows</dt>
          <dd>
            {s.canais.map((c) => (
              <span key={c.canal} className="block">
                {c.canal}: {c.maximo_bytes > 0 ? `${porcento(c.tamanho_bytes, c.maximo_bytes)} ocupado, modo ${c.modo}` : "sem leitura"}
              </span>
            ))}
          </dd>
        </dl>
      )}
    </section>
  );
}

export default async function PaginaServidores() {
  await exigir("servidores");
  const situacao = await lerSituacao(obterBd(), inicioDoPeriodo("7d"));
  return (
    <>
      <Titulo descricao="O que cada agente informou no último sinal, e os eventos perdidos nos últimos 7 dias.">Servidores</Titulo>
      {situacao.length === 0 ? <p>Nenhum servidor cadastrado ainda.</p> : situacao.map((s) => <Servidor key={s.id} s={s} />)}
    </>
  );
}
