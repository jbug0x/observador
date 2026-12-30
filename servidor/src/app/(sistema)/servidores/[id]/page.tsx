import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ServidorAoVivo } from "@/components/ao-vivo/servidores";
import { Ponto, Secao, Situacao } from "@/components/ui";
import { obterBd } from "@/db";
import type { Bd } from "@/db/conexao";
import { lerAoVivo, lerFiltro, situacaoRecente } from "@/lib/ao-vivo";
import { exigir } from "@/lib/auth";
import { lerConfiguracoes } from "@/lib/configuracoes";
import { tiposDoPapel } from "@/lib/eventos";
import { errosDeDisco, impressorasComFalha, nomeDoPerfil } from "@/lib/foco";
import { lerId } from "@/lib/ids";
import { inicioDoPeriodo } from "@/lib/periodos";
import { discoBaixo, type CanalMedido, type SaudeMedida } from "@/lib/situacao";

export const metadata: Metadata = { title: "Servidor" };

const ESTADO: Record<string, string> = { em_execucao: "Em execução", desconhecido: "Sem permissão para consultar" };

const gb = (bytes: number) => `${(bytes / 1024 ** 3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} GB`;
const porcento = (parte: number, todo: number) => (todo > 0 ? Math.round((parte / todo) * 100) : 0);

function descreverLog(c: CanalMedido) {
  if (c.maximo_bytes > 0) return `${porcento(c.tamanho_bytes, c.maximo_bytes)}% ocupado, modo ${c.modo}`;
  return c.erro ? "Sem leitura" : "Lido. O Windows não informa a ocupação ao agente";
}

function Discos({ discos, livreMinimo, largo }: { discos: SaudeMedida["discos"]; livreMinimo: number; largo?: boolean }) {
  return (
    <ul className={`grid gap-5 ${largo ? "md:grid-cols-2 xl:grid-cols-3" : ""}`}>
      {discos.map((d) => {
        const usado = porcento(d.total_bytes - d.livre_bytes, d.total_bytes);
        const baixo = discoBaixo(d, livreMinimo);
        return (
          <li key={d.nome}>
            <p className="flex items-baseline justify-between">
              <span className="font-medium">{d.nome}</span>
              <span className={`tabular-nums ${baixo ? "text-alerta" : ""}`}>{usado}% em uso</span>
            </p>
            <div aria-hidden="true" className="my-1.5 h-2 overflow-hidden rounded-sm bg-realce">
              <div className={`h-full ${baixo ? "bg-alerta" : "bg-acao"}`} style={{ width: `${usado}%` }} />
            </div>
            <p className="text-suave">
              {gb(d.livre_bytes)} livres de {gb(d.total_bytes)}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

async function Impressao({ bd, id, saude }: { bd: Bd; id: number; saude: SaudeMedida | null }) {
  const { total, impressoras, outras } = await impressorasComFalha(bd, id, inicioDoPeriodo("24h"));
  const spooler = saude?.servicos.find((s) => s.nome === "Spooler")?.estado ?? "desconhecido";
  const tom = spooler === "em_execucao" ? "ok" : spooler === "desconhecido" ? "neutro" : "falha";
  return (
    <Secao
      titulo="Impressão"
      lado={<Situacao tom={tom}>Spooler: {spooler === "desconhecido" ? "sem informação" : (ESTADO[spooler] ?? spooler).toLowerCase()}</Situacao>}
    >
      {total === 0 ? (
        <p className="text-suave">Nenhuma falha de impressão recebida nas últimas 24 horas.</p>
      ) : (
        <>
          <p className="mb-2">
            <strong className="tabular-nums">{total.toLocaleString("pt-BR")}</strong> {total === 1 ? "falha" : "falhas"} nas últimas 24 horas
          </p>
          <ul className="divide-y divide-linha">
            {impressoras.map((i) => (
              <li key={i.nome} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
                <span className="min-w-0 font-medium wrap-anywhere">{i.nome}</span>
                <span className="text-suave tabular-nums">
                  {i.total.toLocaleString("pt-BR")} {i.total === 1 ? "falha" : "falhas"}, última em {i.ultima}
                </span>
              </li>
            ))}
          </ul>
          {outras > 0 && <p className="mt-2 text-suave">e mais {outras} com falha</p>}
        </>
      )}
    </Secao>
  );
}

async function Armazenamento({ bd, id, saude, livreMinimo }: { bd: Bd; id: number; saude: SaudeMedida | null; livreMinimo: number }) {
  const { total, ultimo } = await errosDeDisco(bd, id, inicioDoPeriodo("7d"));
  return (
    <Secao
      titulo="Armazenamento"
      lado={
        total === 0 ? (
          <span className="text-suave">Nenhum erro de disco recebido em 7 dias</span>
        ) : (
          <Situacao tom="falha">
            {total.toLocaleString("pt-BR")} {total === 1 ? "erro" : "erros"} de disco em 7 dias, último em {ultimo}
          </Situacao>
        )
      }
    >
      {saude && saude.discos.length > 0 ? (
        <Discos discos={saude.discos} livreMinimo={livreMinimo} largo />
      ) : (
        <p className="text-suave">O agente ainda não informou os discos.</p>
      )}
    </Secao>
  );
}

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function PaginaServidor({ params, searchParams }: Props) {
  const { papel } = await exigir("servidores");
  const id = lerId((await params).id);
  const bd = obterBd();
  const servidor = (await situacaoRecente(bd)).find((s) => s.id === id);
  if (!servidor) notFound();
  const { discoLivreMinimo } = await lerConfiguracoes(bd);
  const { saude, canais, versao, perfil } = servidor;
  const filtro = { ...lerFiltro(await searchParams), servidor: servidor.id };
  const foco =
    perfil === "impressao" ? (
      <Impressao bd={bd} id={servidor.id} saude={saude} />
    ) : perfil === "arquivos" ? (
      <Armazenamento bd={bd} id={servidor.id} saude={saude} livreMinimo={discoLivreMinimo} />
    ) : null;
  return (
    <>
      <ServidorAoVivo
        key={servidor.id}
        id={servidor.id}
        inicial={await lerAoVivo(bd, papel, filtro, { so: "log" })}
        filtroInicial={filtro}
        tipos={tiposDoPapel(papel)}
        foco={foco}
      >
        {saude && saude.discos.length > 0 && perfil !== "arquivos" && (
          <Secao titulo="Discos">
            <Discos discos={saude.discos} livreMinimo={discoLivreMinimo} />
          </Secao>
        )}
        {saude && saude.servicos.length > 0 && (
          <Secao titulo="Serviços">
            <ul className="divide-y divide-linha">
              {saude.servicos.map((v) => (
                <li key={v.nome} className="flex items-center justify-between gap-3 py-2">
                  <span className="flex items-center gap-2.5 font-medium">
                    <Ponto tom={v.estado === "em_execucao" ? "ok" : v.estado === "desconhecido" ? "neutro" : "alerta"} />
                    {v.nome}
                  </span>
                  <span className="text-right text-suave">{ESTADO[v.estado] ?? v.estado}</span>
                </li>
              ))}
            </ul>
          </Secao>
        )}
        <Secao titulo="Coleta">
          <dl className="space-y-3">
            {canais.map((c) => (
              <div key={c.canal}>
                <dt className="font-medium">Log {c.canal}</dt>
                <dd className="text-suave">{descreverLog(c)}</dd>
              </div>
            ))}
            {versao && (
              <div>
                <dt className="font-medium">Agente {versao}</dt>
                <dd className="text-suave">Perfil: {nomeDoPerfil(perfil ?? "basico")}</dd>
              </div>
            )}
          </dl>
        </Secao>
      </ServidorAoVivo>
    </>
  );
}
