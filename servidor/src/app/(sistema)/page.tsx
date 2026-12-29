import type { Metadata } from "next";
import Link from "next/link";
import { ListaDeBloqueios } from "@/components/lista-de-bloqueios";
import { Cartao, Elo, Numero, Titulo } from "@/components/ui";
import { obterBd } from "@/db";
import { exigir, ipDoPedido } from "@/lib/auth";
import { falhasPorIntervalo, listarBloqueios } from "@/lib/bloqueios";
import { dia, hora } from "@/lib/datas";
import { pode } from "@/lib/papeis";
import { inicioDoPeriodo, lerPeriodo, PERIODOS } from "@/lib/periodos";
import { registrarConsulta } from "@/lib/registros";
import { DURACAO_SESSAO_MS } from "@/lib/sessoes";
import { lerSituacao, resumirColeta } from "@/lib/situacao";

export const metadata: Metadata = { title: "Painel" };

const OPCOES = { "24h": "24 horas", "7d": "7 dias", "30d": "30 dias" } as const;
const RECENTES = 6;

function Grafico({ intervalos, rotular }: { intervalos: { inicio: Date; total: number }[]; rotular: (d: Date) => string }) {
  const maior = Math.max(1, ...intervalos.map((i) => i.total));
  const meio = intervalos[Math.floor(intervalos.length / 2)];
  return (
    <div>
      <ol className="flex h-20 items-end gap-0.5 sm:gap-1">
        {intervalos.map((i) => (
          <li
            key={i.inicio.getTime()}
            title={`${rotular(i.inicio)}: ${i.total.toLocaleString("pt-BR")}`}
            style={{ height: `${Math.max(3, (i.total / maior) * 100)}%` }}
            className={`flex-1 rounded-xs ${i.total >= maior * 0.7 ? "bg-ok" : "bg-apagado"}`}
          >
            <span className="sr-only">
              {rotular(i.inicio)}: {i.total}
            </span>
          </li>
        ))}
      </ol>
      <p aria-hidden="true" className="mt-2 flex justify-between font-mono text-xs text-suave">
        <span>{rotular(intervalos[0].inicio)}</span>
        <span>{rotular(meio.inicio)}</span>
        <span>{rotular(intervalos.at(-1)!.inicio)}</span>
      </p>
    </div>
  );
}

export default async function Painel({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const usuario = await exigir("painel");
  const pedido = lerPeriodo((await searchParams).periodo, "24h");
  const periodo = pedido === "90d" ? "30d" : pedido;
  const agora = new Date();
  const desde = inicioDoPeriodo(periodo, agora.getTime());
  const porHora = periodo === "24h";
  const bd = obterBd();
  const veBloqueios = pode(usuario.papel, "bloqueios");
  const veServidores = pode(usuario.papel, "servidores");
  // A tela se atualiza sozinha: um registro por sessão basta.
  if (veBloqueios) {
    const detalhes = { tela: "Painel", periodo: PERIODOS[periodo].rotulo };
    await registrarConsulta(bd, { usuarioId: usuario.id, ip: await ipDoPedido() }, "bloqueios_consultados", detalhes, DURACAO_SESSAO_MS);
  }
  const [situacao, { bloqueios, cortado }, falhas] = await Promise.all([
    lerSituacao(bd, desde),
    listarBloqueios(bd, { desde }),
    falhasPorIntervalo(bd, desde, agora, porHora ? "hour" : "day"),
  ]);
  const comFalha = situacao.filter((s) => s.falhasDeColeta.length > 0);
  const totalDeFalhas = falhas.reduce((soma, f) => soma + f.total, 0);
  const pico = falhas.reduce((maior, f) => (f.total > maior.total ? f : maior));
  const contas = new Set(bloqueios.map((b) => b.sid ?? b.conta.toLowerCase())).size;
  const rotular = porHora ? hora : dia;

  return (
    <>
      <Titulo
        estado={resumirColeta(situacao)}
        descricao={`O que os servidores registraram: ${PERIODOS[periodo].rotulo.toLowerCase()}.`}
        acao={
          <nav aria-label="Período" className="flex gap-1 rounded-xl bg-cartao p-1">
            {Object.entries(OPCOES).map(([valor, rotulo]) => (
              <Link
                key={valor}
                href={`/?periodo=${valor}`}
                prefetch={false}
                aria-current={valor === periodo ? "page" : undefined}
                className={`flex min-h-11 items-center rounded-lg px-4 text-sm ${valor === periodo ? "bg-texto text-lateral" : "hover:bg-realce"}`}
              >
                {rotulo}
              </Link>
            ))}
          </nav>
        }
      >
        Painel
      </Titulo>
      {situacao.length > 0 && (
        <div className="mb-8 grid gap-3 md:grid-cols-2 xl:grid-cols-[1fr_1.7fr_1fr]">
          <Cartao rotulo="Bloqueios" cheio>
            <Numero valor={`${bloqueios.length.toLocaleString("pt-BR")}${cortado ? "+" : ""}`} unidade={contas === 1 ? "em 1 conta" : `em ${contas} contas`} />
            {veBloqueios ? (
              <Elo href={`/bloqueios?periodo=${periodo}`} prefetch={false} className="font-medium text-sobre-ok">
                Ver bloqueios
              </Elo>
            ) : (
              <span className="text-sm">Contas bloqueadas por erro de senha</span>
            )}
          </Cartao>
          <Cartao
            rotulo="Falhas de login"
            lado={pico.total > 0 ? `Pico ${porHora ? "às" : "em"} ${rotular(pico.inicio)}: ${pico.total.toLocaleString("pt-BR")}` : undefined}
            className="md:order-last md:col-span-2 xl:order-none xl:col-span-1"
          >
            <Numero valor={totalDeFalhas.toLocaleString("pt-BR")} unidade="registradas" />
            <Grafico intervalos={falhas} rotular={rotular} />
          </Cartao>
          <Cartao rotulo="Servidores">
            <Numero valor={`${situacao.length - comFalha.length}/${situacao.length}`} unidade="sem falha" />
            <span className="text-sm">
              {comFalha.length > 0 && <span className="block text-falha">Os totais podem estar incompletos.</span>}
              {veServidores ? <Elo href="/servidores">Ver servidores</Elo> : comFalha.length === 0 && "Coleta em dia"}
            </span>
          </Cartao>
        </div>
      )}
      {veBloqueios && situacao.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-medium">Últimos bloqueios</h2>
          {bloqueios.length === 0 ? <p className="text-suave">Nenhum bloqueio recebido neste período.</p> : <ListaDeBloqueios bloqueios={bloqueios.slice(0, RECENTES)} />}
        </section>
      )}
    </>
  );
}
