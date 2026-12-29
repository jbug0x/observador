import type { Metadata } from "next";
import Link from "next/link";
import { AvisoColeta } from "@/components/aviso-coleta";
import { Campo, Entrada, Selecao, Tabela, Titulo } from "@/components/ui";
import { obterBd } from "@/db";
import { exigir, ipDoPedido } from "@/lib/auth";
import { listarBloqueios } from "@/lib/bloqueios";
import { dataHora } from "@/lib/datas";
import { inicioDoPeriodo, lerPeriodo, PERIODOS } from "@/lib/periodos";
import { registrarConsulta } from "@/lib/registros";
import { lerSituacao } from "@/lib/situacao";

export const metadata: Metadata = { title: "Bloqueios" };

type Busca = Promise<Record<string, string | string[] | undefined>>;

export default async function PaginaBloqueios({ searchParams }: { searchParams: Busca }) {
  const usuario = await exigir("bloqueios");
  const busca = await searchParams;
  const periodo = lerPeriodo(busca.periodo);
  const conta = typeof busca.conta === "string" ? busca.conta.trim().slice(0, 100) : "";
  const desde = inicioDoPeriodo(periodo);
  const bd = obterBd();
  await registrarConsulta(bd, { usuarioId: usuario.id, ip: await ipDoPedido() }, "bloqueios_consultados", {
    periodo: PERIODOS[periodo].rotulo,
    ...(conta && { conta }),
  });
  const [{ bloqueios, cortado }, situacao] = await Promise.all([
    listarBloqueios(bd, { desde, conta: conta || undefined }),
    lerSituacao(bd, desde),
  ]);

  return (
    <>
      <Titulo descricao="Contas bloqueadas por erro de senha. O mesmo bloqueio visto por mais de um servidor aparece uma vez só.">
        Bloqueios
      </Titulo>
      <AvisoColeta situacao={situacao} />
      <form className="mb-6 flex flex-wrap items-end gap-4">
        <div className="w-64">
          <Campo rotulo="Conta">
            <Entrada name="conta" type="search" defaultValue={conta} placeholder="Parte do nome" />
          </Campo>
        </div>
        <div className="w-52">
          <Campo rotulo="Período">
            <Selecao name="periodo" defaultValue={periodo}>
              {Object.entries(PERIODOS).map(([valor, { rotulo }]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </Selecao>
          </Campo>
        </div>
        <button className="rounded-md bg-teal-800 px-4 py-2 font-medium text-white hover:bg-teal-900">Filtrar</button>
      </form>
      {bloqueios.length === 0 ? (
        <p>Nenhum bloqueio recebido {conta ? `de contas com “${conta}” ` : ""}neste período.</p>
      ) : (
        <>
          <p className="mb-2">
            {bloqueios.length} {bloqueios.length === 1 ? "bloqueio" : "bloqueios"}
            {cortado && ". São muitos: só os mais recentes aparecem. Reduza o período para ver os demais"}
          </p>
          <Tabela colunas={["Quando", "Conta", "Computador de origem", "Visto por", "Desbloqueio manual"]}>
            {bloqueios.map((b) => (
              <tr key={b.chave}>
                <td className="whitespace-nowrap">
                  <Link href={`/bloqueios/${b.chave}`} prefetch={false} className="font-medium text-teal-900 underline">
                    {dataHora(b.inicio)}
                  </Link>
                </td>
                <td>{b.conta}</td>
                <td>{b.maquina ?? "Não informado"}</td>
                <td>{b.servidores.join(", ")}</td>
                <td>{b.desbloqueio ? dataHora(b.desbloqueio.em) : "Não registrado"}</td>
              </tr>
            ))}
          </Tabela>
          <p className="mt-3 max-w-prose text-sm text-slate-600">
            “Não registrado” não quer dizer que a conta continua bloqueada: o Windows não registra o desbloqueio automático, por tempo.
          </p>
        </>
      )}
    </>
  );
}
