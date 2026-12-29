import type { Metadata } from "next";
import { AvisoColeta } from "@/components/aviso-coleta";
import { ListaDeBloqueios } from "@/components/lista-de-bloqueios";
import { BOTAO_PRINCIPAL, Campo, Entrada, Selecao, Titulo } from "@/components/ui";
import { obterBd } from "@/db";
import { exigir, ipDoPedido } from "@/lib/auth";
import { listarBloqueios } from "@/lib/bloqueios";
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
        <button className={BOTAO_PRINCIPAL}>Filtrar</button>
      </form>
      {bloqueios.length === 0 ? (
        <p>Nenhum bloqueio recebido {conta ? `de contas com “${conta}” ` : ""}neste período.</p>
      ) : (
        <>
          <p className="mb-3">
            {bloqueios.length} {bloqueios.length === 1 ? "bloqueio" : "bloqueios"}
            {cortado && ". São muitos: só os mais recentes aparecem. Reduza o período para ver os demais"}
          </p>
          <ListaDeBloqueios bloqueios={bloqueios} />
          <p className="mt-3 max-w-prose text-sm text-suave">
            “Não registrado” não quer dizer que a conta continua bloqueada: o Windows não registra o desbloqueio automático, por tempo.
          </p>
        </>
      )}
    </>
  );
}
