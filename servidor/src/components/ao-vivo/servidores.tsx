"use client";

import { useState, type ReactNode } from "react";
import { Titulo } from "@/components/ui";
import type { DadosAoVivo, FiltroAoVivo } from "@/lib/ao-vivo";
import type { TipoDeEvento } from "@/lib/eventos";
import { JanelaDeAnalise } from "./analise";
import { Log } from "./log";
import { CartaoDoServidor, notaDaMemoria, Ritmo, Uso } from "./pecas";
import { useAoVivo } from "./usar-ao-vivo";
import { useFiltro } from "./usar-filtro";

export function ServidoresAoVivo({ inicial }: { inicial: DadosAoVivo }) {
  const { coleta, servidores, conectado } = useAoVivo("so=servidores", inicial);
  return (
    <>
      <Titulo estado={coleta} descricao="Escolha um servidor para ver discos, serviços e o log só dele.">
        Servidores
      </Titulo>
      <div className="grid gap-3 md:grid-cols-2">
        {servidores.map((s) => (
          <CartaoDoServidor key={s.id} servidor={s} conectado={conectado} completo />
        ))}
      </div>
    </>
  );
}

/** Medidas e log de um servidor. O que muda devagar vem pronto do servidor, em children. */
export function ServidorAoVivo({
  id,
  inicial,
  filtroInicial,
  tipos,
  children,
}: {
  id: number;
  inicial: DadosAoVivo;
  filtroInicial: FiltroAoVivo;
  tipos: TipoDeEvento[];
  children: ReactNode;
}) {
  const { filtro, consulta, mudar } = useFiltro(filtroInicial, "log");
  const { servidores, ...log } = useAoVivo(consulta, inicial);
  const [analise, setAnalise] = useState<string | null>(null);
  const s = servidores.find((x) => x.id === id);
  if (!s) return <p>Este servidor não está mais ativo.</p>;
  return (
    <>
      <Titulo
        estado={{ tom: s.tom, texto: s.tom === "ok" ? "Enviando normalmente" : s.tom === "alerta" ? "Merece atenção" : "Problema na coleta" }}
        descricao={s.ultimoSinal ? `Último sinal completo em ${s.ultimoSinal}.` : "Aguardando o primeiro sinal."}
      >
        {s.nome}
      </Titulo>
      {s.problemas.length > 0 && (
        <ul className={`mb-3 list-disc space-y-1 rounded-xl py-4 pr-4 pl-9 ${s.tom === "falha" ? "bg-fundo-falha text-falha" : "bg-fundo-alerta text-alerta"}`}>
          {s.problemas.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <section className="mb-3 rounded-xl bg-cartao p-5 sm:p-6">
        <p className="mb-4 text-right">
          <Ritmo servidor={s} conectado={log.conectado} />
        </p>
        <div className="grid gap-8 md:grid-cols-2">
          <Uso rotulo="Processador" pontos={s.cpu} grande />
          <Uso rotulo="Memória" pontos={s.memoria} nota={notaDaMemoria(s)} grande />
        </div>
      </section>
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <Log {...log} tipos={tipos} tipo={filtro.tipo} q={filtro.q} mudar={mudar} analisar={setAnalise} />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-1">{children}</div>
      </div>
      {analise && (
        <JanelaDeAnalise conta={analise} periodoInicial={filtro.periodo} abrir={setAnalise} filtrar={(conta) => mudar({ q: conta, tipo: null })} />
      )}
    </>
  );
}
