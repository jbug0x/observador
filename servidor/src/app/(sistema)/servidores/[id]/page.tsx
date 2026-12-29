import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Bloco } from "@/components/ao-vivo/pecas";
import { ServidorAoVivo } from "@/components/ao-vivo/servidores";
import { Elo, Ponto } from "@/components/ui";
import { obterBd } from "@/db";
import { lerAoVivo, lerFiltro, situacaoRecente } from "@/lib/ao-vivo";
import { exigir } from "@/lib/auth";
import { tiposDoPapel } from "@/lib/eventos";
import { lerId } from "@/lib/ids";
import { DISCO_BAIXO, type CanalMedido } from "@/lib/situacao";

export const metadata: Metadata = { title: "Servidor" };

const TRACOS = 25;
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
  const { saude, canais, versao, perfil } = servidor;
  const filtro = { ...lerFiltro(await searchParams), servidor: servidor.id };
  return (
    <>
      <p className="mb-5">
        <Elo href="/servidores">Voltar para servidores</Elo>
      </p>
      <ServidorAoVivo key={servidor.id} id={servidor.id} inicial={await lerAoVivo(bd, papel, filtro, { so: "log" })} filtroInicial={filtro} tipos={tiposDoPapel(papel)}>
        {saude && saude.discos.length > 0 && (
          <Bloco titulo="Discos">
            <ul className="space-y-5">
              {saude.discos.map((d) => {
                const usado = porcento(d.total_bytes - d.livre_bytes, d.total_bytes);
                const baixo = d.total_bytes > 0 && d.livre_bytes / d.total_bytes < DISCO_BAIXO;
                return (
                  <li key={d.nome}>
                    <p className="flex items-baseline justify-between text-sm">
                      <span className="font-medium">{d.nome}</span>
                      <span className={`font-mono text-[13px] ${baixo ? "text-alerta" : ""}`}>{usado}% em uso</span>
                    </p>
                    <div aria-hidden="true" className="my-2 flex h-3.5 gap-0.75">
                      {Array.from({ length: TRACOS }, (_, i) => (
                        <span key={i} className={`flex-1 rounded-xs ${i >= Math.max(1, Math.round((usado / 100) * TRACOS)) ? "bg-linha" : baixo ? "bg-alerta" : "bg-ok"}`} />
                      ))}
                    </div>
                    <p className="text-sm text-suave">
                      {gb(d.livre_bytes)} livres de {gb(d.total_bytes)}
                    </p>
                  </li>
                );
              })}
            </ul>
          </Bloco>
        )}
        {saude && saude.servicos.length > 0 && (
          <Bloco titulo="Serviços">
            <ul className="divide-y divide-linha text-sm">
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
          </Bloco>
        )}
        <Bloco titulo="Coleta">
          <dl className="space-y-3 text-sm">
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
        </Bloco>
      </ServidorAoVivo>
    </>
  );
}
