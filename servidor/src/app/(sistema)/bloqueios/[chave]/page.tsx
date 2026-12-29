import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AvisoColeta } from "@/components/aviso-coleta";
import { Cartao, Dado, Elo, Numero, Ponto, Tabela, Titulo } from "@/components/ui";
import { obterBd } from "@/db";
import { exigir, ipDoPedido } from "@/lib/auth";
import { abrirBloqueio, ANTES_MS, falhasDoBloqueio, JANELA_MS, MAXIMO_FALHAS, origensProvaveis } from "@/lib/bloqueios";
import { dataHora, dia, hora } from "@/lib/datas";
import { motivoDaFalha, tipoDaFalha } from "@/lib/explicacoes";
import { registrarConsulta } from "@/lib/registros";
import { lerSituacao } from "@/lib/situacao";

export const metadata: Metadata = { title: "Bloqueio" };

export default async function PaginaBloqueio({ params }: { params: Promise<{ chave: string }> }) {
  const usuario = await exigir("bloqueios");
  const bd = obterBd();
  const bloqueio = await abrirBloqueio(bd, (await params).chave);
  if (!bloqueio) notFound();
  await registrarConsulta(bd, { usuarioId: usuario.id, ip: await ipDoPedido() }, "bloqueio_aberto", {
    conta: bloqueio.conta,
    inicio: dataHora(bloqueio.inicio),
  });
  const [falhas, situacao] = await Promise.all([
    falhasDoBloqueio(bd, bloqueio),
    lerSituacao(bd, new Date(bloqueio.inicio.getTime() - ANTES_MS)),
  ]);
  const origens = origensProvaveis(falhas);

  const comecoDaLinha = bloqueio.inicio.getTime() - ANTES_MS;
  const posicao = (quando: Date) => `${((quando.getTime() - comecoDaLinha) / (ANTES_MS + JANELA_MS)) * 100}%`;
  const antes = falhas.filter((f) => f.ocorridoEm <= bloqueio.inicio).length;

  return (
    <>
      <p className="mb-5">
        <Elo href="/bloqueios">Voltar para bloqueios</Elo>
      </p>
      <Titulo descricao={`Bloqueada em ${dataHora(bloqueio.inicio)}. Visto por ${bloqueio.servidores.join(", ")}.`}>{bloqueio.conta}</Titulo>
      <AvisoColeta situacao={situacao} />
      <div className="mb-8 grid gap-3 md:grid-cols-2 xl:grid-cols-[1.6fr_1fr_1fr]">
        <Cartao rotulo={bloqueio.maquina || origens.length === 0 ? "Computador de origem" : "Origem provável"} cheio className="md:col-span-2 xl:col-span-1">
          <p className="text-4xl leading-none font-light tracking-tight break-all sm:text-5xl">{bloqueio.maquina ?? origens[0]?.origem ?? "Não informado"}</p>
          <span className="text-sm">
            {bloqueio.maquina
              ? "Informado pelo Windows no evento de bloqueio."
              : origens.length > 0
                ? "O Windows não informou. É a origem mais comum nas falhas abaixo."
                : "O Windows não informou, e nenhuma falha mostrou a origem."}
          </span>
        </Cartao>
        <Cartao rotulo="Falhas antes do bloqueio">
          <Numero valor={`${antes}${falhas.length === MAXIMO_FALHAS ? "+" : ""}`} unidade={antes === 1 ? "registro" : "registros"} />
          <span className="text-sm text-suave">Na meia hora anterior</span>
        </Cartao>
        <Cartao rotulo="Desbloqueio manual">
          {bloqueio.desbloqueio ? (
            <>
              <Numero valor={hora(bloqueio.desbloqueio.em)} unidade={dia(bloqueio.desbloqueio.em)} />
              <span className="text-sm break-words text-suave">{bloqueio.desbloqueio.por ? `Por ${bloqueio.desbloqueio.por}` : "Autor não informado"}</span>
            </>
          ) : (
            <>
              <p className="text-2xl font-light">Não registrado</p>
              <span className="text-sm text-suave">A conta pode ter sido liberada sozinha, por tempo.</span>
            </>
          )}
        </Cartao>
      </div>

      {falhas.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-lg font-medium">Linha do tempo</h2>
          <div className="rounded-xl bg-cartao p-5">
            <div aria-hidden="true" className="relative h-16">
              <span className="absolute inset-x-0 top-1/2 h-px bg-controle" />
              {falhas.map((f) => (
                <span key={f.chave} title={dataHora(f.ocorridoEm)} style={{ left: posicao(f.ocorridoEm) }} className="absolute top-1/4 h-1/2 w-0.75 -translate-x-1/2 rounded-full bg-falha" />
              ))}
              <span title={dataHora(bloqueio.inicio)} style={{ left: posicao(bloqueio.inicio) }} className="absolute inset-y-0 w-1 -translate-x-1/2 rounded-full bg-texto" />
            </div>
            <p className="mt-2 flex justify-between font-mono text-xs text-suave">
              <span>{hora(new Date(comecoDaLinha))}</span>
              <span>{hora(new Date(bloqueio.inicio.getTime() + JANELA_MS))}</span>
            </p>
            <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
              <span className="flex items-center gap-2">
                <Ponto tom="falha" />
                Falha de login
              </span>
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className="size-2 rounded-full bg-texto" />
                Bloqueio
              </span>
            </p>
          </div>
        </section>
      )}

      <h2 className="mb-1 text-lg font-medium">Falhas de login</h2>
      <p className="mb-3 max-w-prose text-suave">
        Da meia hora anterior até 2 minutos depois. Uma mesma tentativa pode aparecer em mais de um servidor.
      </p>
      {falhas.length === 0 ? (
        <p className="max-w-prose">
          Nenhuma falha recebida. Confira se a auditoria de falhas do Kerberos e do NTLM está ligada nos controladores de domínio.
        </p>
      ) : (
        <>
          {origens.length > 0 && (
            <p className="mb-3">
              Origens: {origens.slice(0, 5).map((o) => `${o.origem} (${o.vezes})`).join(", ")}
              {origens.length > 5 && ` e mais ${origens.length - 5}`}.
            </p>
          )}
          <Tabela colunas={["Quando", "Motivo", "Tipo", "Computador", "Endereço", "Visto por"]}>
            {falhas.map((f) => (
              <tr key={f.chave}>
                <Dado>{dataHora(f.ocorridoEm)}</Dado>
                <td title={f.codigo ?? undefined}>{motivoDaFalha(f.eventoId, f.codigo)}</td>
                <td>{tipoDaFalha(f.eventoId)}</td>
                <Dado>{f.maquina}</Dado>
                <Dado>{f.ip}</Dado>
                <Dado>{f.servidor}</Dado>
              </tr>
            ))}
          </Tabela>
          {falhas.length === MAXIMO_FALHAS && <p className="mt-2">Só as {MAXIMO_FALHAS} falhas mais recentes aparecem.</p>}
        </>
      )}
      <p className="mt-6 text-sm text-suave">
        SID da conta: <span className="font-mono text-[13px] break-all text-texto">{bloqueio.sid ?? "Não informado"}</span>
      </p>
    </>
  );
}
