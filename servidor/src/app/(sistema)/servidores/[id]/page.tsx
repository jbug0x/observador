import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ServidorAoVivo } from "@/components/ao-vivo/servidores";
import { Ponto, Secao } from "@/components/ui";
import { obterBd } from "@/db";
import { lerAoVivo, lerFiltro, situacaoRecente } from "@/lib/ao-vivo";
import { exigir } from "@/lib/auth";
import { lerConfiguracoes } from "@/lib/configuracoes";
import { tiposDoPapel } from "@/lib/eventos";
import { lerId } from "@/lib/ids";
import { discoBaixo, type CanalMedido } from "@/lib/situacao";

export const metadata: Metadata = { title: "Servidor" };

const ESTADO: Record<string, string> = { em_execucao: "Em execução", desconhecido: "Sem permissão para consultar" };

const gb = (bytes: number) => `${(bytes / 1024 ** 3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} GB`;
const porcento = (parte: number, todo: number) => (todo > 0 ? Math.round((parte / todo) * 100) : 0);

function descreverLog(c: CanalMedido) {
  if (c.maximo_bytes > 0) return `${porcento(c.tamanho_bytes, c.maximo_bytes)}% ocupado, modo ${c.modo}`;
  return c.erro ? "Sem leitura" : "Lido. O Windows não informa a ocupação ao agente";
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
  return (
    <>
      <ServidorAoVivo key={servidor.id} id={servidor.id} inicial={await lerAoVivo(bd, papel, filtro, { so: "log" })} filtroInicial={filtro} tipos={tiposDoPapel(papel)}>
        {saude && saude.discos.length > 0 && (
          <Secao titulo="Discos">
            <ul className="space-y-5">
              {saude.discos.map((d) => {
                const usado = porcento(d.total_bytes - d.livre_bytes, d.total_bytes);
                const baixo = discoBaixo(d, discoLivreMinimo);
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
                <dd className="text-suave">Perfil {perfil}</dd>
              </div>
            )}
          </dl>
        </Secao>
      </ServidorAoVivo>
    </>
  );
}
