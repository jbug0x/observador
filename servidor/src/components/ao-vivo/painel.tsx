"use client";

import { Titulo } from "@/components/ui";
import type { DadosAoVivo, FiltroAoVivo } from "@/lib/ao-vivo";
import type { TipoDeEvento } from "@/lib/eventos";
import { Log } from "./log";
import { Bloco, CartaoDoServidor, Segmentos } from "./pecas";
import { useAoVivo } from "./usar-ao-vivo";
import { useFiltro } from "./usar-filtro";

const PERIODOS = [
  { valor: "24h" as const, texto: "24 horas" },
  { valor: "7d" as const, texto: "7 dias" },
  { valor: "30d" as const, texto: "30 dias" },
];
const numero = (n: number) => n.toLocaleString("pt-BR");

type Resumo = NonNullable<DadosAoVivo["resumo"]>;

function Barras({ intervalos }: { intervalos: Resumo["intervalos"] }) {
  const maior = Math.max(1, ...intervalos.map((i) => i.total));
  return (
    <div>
      <ol className="flex h-16 items-end gap-0.5">
        {intervalos.map((i, n) => (
          <li
            key={n}
            title={`${i.rotulo}: ${numero(i.total)}`}
            style={{ height: `${Math.max(3, (i.total / maior) * 100)}%` }}
            className={`flex-1 rounded-xs ${i.total >= maior * 0.7 ? "bg-alerta" : "bg-apagado"}`}
          >
            <span className="sr-only">
              {i.rotulo}: {i.total}
            </span>
          </li>
        ))}
      </ol>
      <p aria-hidden="true" className="mt-1.5 flex justify-between font-mono text-xs text-suave">
        <span>{intervalos[0]?.rotulo}</span>
        <span>{intervalos.at(-1)?.rotulo}</span>
      </p>
    </div>
  );
}

function Bloqueios({ resumo, filtrar }: { resumo: Resumo; filtrar: (conta: string) => void }) {
  return (
    <section className="rounded-xl bg-ok p-5 text-sobre-ok">
      <h2 className="text-lg font-medium">Contas bloqueadas</h2>
      <p className="mt-3 text-6xl leading-none font-light tracking-tighter tabular-nums">
        {numero(resumo.bloqueios)}
        {resumo.cortado && "+"}
      </p>
      {resumo.ultimos.length > 0 && (
        <ul className="mt-4 divide-y divide-sobre-ok/20 text-sm">
          {resumo.ultimos.map((b) => (
            <li key={b.conta + b.quando}>
              <button type="button" onClick={() => filtrar(b.conta)} className="w-full py-2.5 text-left hover:underline">
                <span className="flex justify-between gap-3">
                  <span className="truncate font-medium">{b.conta}</span>
                  <span className="font-mono text-xs whitespace-nowrap">{b.quando}</span>
                </span>
                <span className="block break-words">
                  {b.origem ? `De ${b.origem}, ` : ""}
                  {b.origem ? "em" : "Em"} {b.onde}
                  {b.liberada && ". Já desbloqueada"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Falhas({ resumo, filtrar }: { resumo: Resumo; filtrar: (conta: string) => void }) {
  return (
    <Bloco titulo="Falhas de login">
      <p className="mb-4 flex items-baseline gap-2">
        <span className="text-4xl leading-none font-light tracking-tighter tabular-nums">{numero(resumo.falhas)}</span>
        <span className="text-sm text-suave">{resumo.falhas === 1 ? "tentativa de login" : "tentativas de login"}</span>
      </p>
      <Barras intervalos={resumo.intervalos} />
      {resumo.contas.length > 0 && (
        <ul className="mt-4 divide-y divide-linha text-sm">
          {resumo.contas.map((c) => (
            <li key={c.conta ?? ""}>
              <button type="button" onClick={() => c.conta && filtrar(c.conta)} className="w-full py-2.5 text-left hover:bg-realce">
                <span className="flex justify-between gap-3">
                  <span className="truncate font-medium">{c.conta ?? "Conta não informada"}</span>
                  <span className="font-mono text-[13px]">{numero(c.total)}×</span>
                </span>
                <span className="block break-words text-suave">
                  {c.motivo}
                  {c.origem && `, de ${c.origem}`}, em {c.onde}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Bloco>
  );
}

export function PainelAoVivo({ inicial, filtroInicial, tipos }: { inicial: DadosAoVivo; filtroInicial: FiltroAoVivo; tipos: TipoDeEvento[] }) {
  const { filtro, consulta, mudar } = useFiltro(filtroInicial);
  const { coleta, servidores, resumo, ...log } = useAoVivo(consulta, inicial);
  const filtrar = (conta: string) => mudar({ q: conta, tipo: null });
  return (
    <>
      <Titulo
        estado={coleta}
        acao={
          <div className="flex max-w-full flex-wrap gap-2">
            {servidores.length > 1 && (
              <Segmentos
                rotulo="Servidor"
                opcoes={[{ valor: null as number | null, texto: "Todos" }, ...servidores.map((s) => ({ valor: s.id as number | null, texto: s.nome }))]}
                atual={filtro.servidor}
                trocar={(servidor) => mudar({ servidor })}
              />
            )}
            <Segmentos rotulo="Período dos totais" opcoes={PERIODOS} atual={filtro.periodo as "24h"} trocar={(periodo) => mudar({ periodo })} />
          </div>
        }
      >
        Painel
      </Titulo>
      {servidores.length > 0 && (
        <div className="mb-3 grid gap-3 md:grid-cols-2">
          {servidores.map((s) => (
            <CartaoDoServidor key={s.id} servidor={s} conectado={log.conectado} />
          ))}
        </div>
      )}
      <div className={`grid items-start gap-3 ${tipos.length > 0 ? "xl:grid-cols-[minmax(0,1fr)_21rem]" : "md:grid-cols-2"}`}>
        {tipos.length > 0 && <Log {...log} tipos={tipos} tipo={filtro.tipo} q={filtro.q} mudar={mudar} />}
        {resumo && (
          <div className={tipos.length > 0 ? "grid gap-3 md:grid-cols-2 xl:grid-cols-1" : "contents"}>
            <Bloqueios resumo={resumo} filtrar={filtrar} />
            <Falhas resumo={resumo} filtrar={filtrar} />
          </div>
        )}
      </div>
    </>
  );
}
