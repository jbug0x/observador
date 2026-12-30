"use client";

import { useState, type ReactNode } from "react";
import { Secao, Titulo } from "@/components/ui";
import type { DadosAoVivo, FiltroAoVivo } from "@/lib/ao-vivo";
import type { TipoDeEvento } from "@/lib/eventos";
import { Log } from "./log";
import { JanelaDeAnalise } from "./analise";
import { Barras, numero, PERIODOS, Segmentos, TabelaDeServidores } from "./pecas";
import { useAoVivo } from "./usar-ao-vivo";
import { useFiltro } from "./usar-filtro";

type Resumo = NonNullable<DadosAoVivo["resumo"]>;

function Bloqueios({ resumo, analisar }: { resumo: Resumo; analisar: (conta: string) => void }) {
  return (
    <Secao titulo="Contas bloqueadas" lado={<Total>{`${numero(resumo.bloqueios)}${resumo.cortado ? " ou mais" : ""}`}</Total>}>
      {resumo.bloqueios === 0 && <p className="text-suave">Nenhum bloqueio no período.</p>}
      <ul className="-my-2 divide-y divide-linha">
        {resumo.ultimos.map((b) => (
          <li key={b.conta + b.quando}>
            <Item titulo={b.conta} lado={b.quando} abrir={() => analisar(b.conta)}>
              {b.origem ? `De ${b.origem}, em ${b.onde}` : `Em ${b.onde}`}
              {b.liberada && ". Já desbloqueada"}
            </Item>
          </li>
        ))}
      </ul>
    </Secao>
  );
}

function Falhas({ resumo, analisar }: { resumo: Resumo; analisar: (conta: string) => void }) {
  return (
    <Secao titulo="Falhas de login" lado={<Total>{numero(resumo.falhas)}</Total>}>
      <Barras intervalos={resumo.intervalos} />
      {resumo.contas.length > 0 && (
        <>
          <h3 className="mt-4 mb-1 font-medium">Contas com mais falhas</h3>
          <ul className="divide-y divide-linha">
            {resumo.contas.map((c) => (
              <li key={c.conta ?? ""}>
                <Item titulo={c.conta ?? "Conta não informada"} lado={numero(c.total)} abrir={c.conta ? () => analisar(c.conta!) : undefined}>
                  {c.motivo}
                  {c.origem && `, de ${c.origem}`}, em {c.onde}
                </Item>
              </li>
            ))}
          </ul>
        </>
      )}
    </Secao>
  );
}

const Total = ({ children }: { children: string }) => <span className="font-semibold tabular-nums">{children}</span>;

function Item({ titulo, lado, abrir, children }: { titulo: string; lado: string; abrir?: () => void; children: ReactNode }) {
  return (
    <button type="button" disabled={!abrir} onClick={abrir} className="w-full py-2 text-left enabled:hover:bg-realce">
      <span className="flex justify-between gap-3">
        <span className="min-w-0 font-medium wrap-anywhere">{titulo}</span>
        <span className="whitespace-nowrap tabular-nums">{lado}</span>
      </span>
      <span className="block wrap-anywhere text-suave">{children}</span>
    </button>
  );
}

export function PainelAoVivo({ inicial, filtroInicial, tipos }: { inicial: DadosAoVivo; filtroInicial: FiltroAoVivo; tipos: TipoDeEvento[] }) {
  const { filtro, consulta, mudar } = useFiltro(filtroInicial);
  const { coleta, servidores, resumo, ...log } = useAoVivo(consulta, inicial);
  const [analise, setAnalise] = useState<string | null>(null);
  return (
    <>
      <Titulo
        estado={coleta}
        ajuda="painel"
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
            <Segmentos rotulo="Período dos totais" opcoes={PERIODOS} atual={filtro.periodo} trocar={(periodo) => mudar({ periodo })} />
          </div>
        }
      >
        Painel
      </Titulo>
      {servidores.length > 0 && (
        <div className="mb-4">
          <TabelaDeServidores servidores={servidores} conectado={log.conectado} />
        </div>
      )}
      <div className={`grid items-start gap-4 ${tipos.length > 0 ? "xl:grid-cols-[minmax(0,1fr)_21rem]" : "md:grid-cols-2"}`}>
        {tipos.length > 0 && <Log {...log} tipos={tipos} tipo={filtro.tipo} q={filtro.q} mudar={mudar} analisar={setAnalise} />}
        {resumo && (
          <div className={tipos.length > 0 ? "grid items-start gap-4 md:grid-cols-2 xl:grid-cols-1" : "contents"}>
            <Bloqueios resumo={resumo} analisar={setAnalise} />
            <Falhas resumo={resumo} analisar={setAnalise} />
          </div>
        )}
      </div>
      {analise && (
        <JanelaDeAnalise conta={analise} periodoInicial={filtro.periodo} abrir={setAnalise} filtrar={(conta) => mudar({ q: conta, tipo: null })} />
      )}
    </>
  );
}
