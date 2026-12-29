import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AvisoColeta } from "@/components/aviso-coleta";
import { Tabela, Titulo } from "@/components/ui";
import { obterBd } from "@/db";
import { exigir, ipDoPedido } from "@/lib/auth";
import { abrirBloqueio, ANTES_MS, falhasDoBloqueio, MAXIMO_FALHAS, origensProvaveis } from "@/lib/bloqueios";
import { dataHora } from "@/lib/datas";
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

  return (
    <>
      <p className="mb-2">
        <Link href="/bloqueios" className="text-teal-900 underline">
          Voltar para bloqueios
        </Link>
      </p>
      <Titulo descricao={`Conta bloqueada em ${dataHora(bloqueio.inicio)}.`}>{bloqueio.conta}</Titulo>
      <AvisoColeta situacao={situacao} />
      <dl className="mb-8 grid max-w-2xl gap-x-6 gap-y-3 sm:grid-cols-[14rem_1fr] [&_dt]:text-slate-600">
        <dt>Computador de origem</dt>
        <dd>
          {bloqueio.maquina ? (
            <strong>{bloqueio.maquina}</strong>
          ) : origens.length > 0 ? (
            <>
              <strong>Provável: {origens[0].origem}</strong>
              <span className="block text-sm text-slate-600">O Windows não informou. É a origem mais comum nas falhas abaixo.</span>
            </>
          ) : (
            "Não informado pelo Windows"
          )}
        </dd>
        <dt>Visto por</dt>
        <dd>{bloqueio.servidores.join(", ")}</dd>
        <dt>Desbloqueio manual</dt>
        <dd>
          {bloqueio.desbloqueio
            ? `${dataHora(bloqueio.desbloqueio.em)}${bloqueio.desbloqueio.por ? `, por ${bloqueio.desbloqueio.por}` : ""}`
            : "Não registrado. A conta pode ter sido liberada sozinha, por tempo."}
        </dd>
        <dt>SID da conta</dt>
        <dd className="break-all">{bloqueio.sid ?? "Não informado"}</dd>
      </dl>

      <h2 className="mb-1 text-lg font-semibold">Falhas de login antes do bloqueio</h2>
      <p className="mb-3 max-w-prose text-slate-600">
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
                <td className="whitespace-nowrap">{dataHora(f.ocorridoEm)}</td>
                <td title={f.codigo ?? undefined}>{motivoDaFalha(f.eventoId, f.codigo)}</td>
                <td>{tipoDaFalha(f.eventoId)}</td>
                <td>{f.maquina ?? "Não informado"}</td>
                <td>{f.ip ?? "Não informado"}</td>
                <td>{f.servidor}</td>
              </tr>
            ))}
          </Tabela>
          {falhas.length === MAXIMO_FALHAS && <p className="mt-2">Só as {MAXIMO_FALHAS} falhas mais recentes aparecem.</p>}
        </>
      )}
    </>
  );
}
