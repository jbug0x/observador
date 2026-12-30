"use client";

import { useState, type ReactNode } from "react";
import { Secao, Titulo } from "@/components/ui";
import type { DadosAoVivo, FiltroAoVivo } from "@/lib/ao-vivo";
import type { TipoDeEvento } from "@/lib/eventos";
import { JanelaDeAnalise } from "./analise";
import { Log } from "./log";
import { notaDaMemoria, Ritmo, TabelaDeServidores, Uso } from "./pecas";
import { useAoVivo } from "./usar-ao-vivo";
import { useFiltro } from "./usar-filtro";

export function ServidoresAoVivo({ inicial }: { inicial: DadosAoVivo }) {
  const { coleta, servidores, conectado } = useAoVivo("so=servidores", inicial);
  return (
    <>
      <Titulo estado={coleta} ajuda="servidores" descricao="Escolha um servidor para ver discos, serviços e o log só dele.">
        Servidores
      </Titulo>
      {servidores.length > 0 ? (
        <TabelaDeServidores servidores={servidores} conectado={conectado} completa />
      ) : (
        <p className="text-suave">Nenhum servidor cadastrado. Um administrador pode cadastrar em Configurações.</p>
      )}
    </>
  );
}

/** Medidas e log de um servidor. O que muda devagar vem pronto do servidor, em children. */
export function ServidorAoVivo({
  id,
  inicial,
  filtroInicial,
  tipos,
  foco,
  children,
}: {
  id: number;
  inicial: DadosAoVivo;
  filtroInicial: FiltroAoVivo;
  tipos: TipoDeEvento[];
  /** O que mais importa na função deste servidor. Vem antes das medidas. */
  foco?: ReactNode;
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
        voltar={{ endereco: "/servidores", rotulo: "Servidores" }}
        estado={{ tom: s.tom, texto: s.tom === "ok" ? "Enviando normalmente" : s.tom === "alerta" ? "Merece atenção" : "Problema na coleta" }}
        descricao={s.ultimoSinal ? `Último sinal completo em ${s.ultimoSinal}.` : "Aguardando o primeiro sinal."}
      >
        {s.nome}
      </Titulo>
      {s.problemas.length > 0 && (
        <ul className={`mb-4 list-disc space-y-1 rounded-md border py-3 pr-4 pl-9 ${s.tom === "falha" ? "border-falha bg-fundo-falha" : "border-alerta bg-fundo-alerta"}`}>
          {s.problemas.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {foco && <div className="mb-4">{foco}</div>}
      <div className="mb-4">
        <Secao titulo="Uso agora" lado={<Ritmo servidor={s} conectado={log.conectado} />}>
          <div className="grid gap-6 md:grid-cols-2">
            <Uso rotulo="Processador" pontos={s.cpu} />
            <Uso rotulo="Memória" pontos={s.memoria} nota={notaDaMemoria(s)} />
          </div>
        </Secao>
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <Log {...log} tipos={tipos} tipo={filtro.tipo} q={filtro.q} mudar={mudar} analisar={setAnalise} />
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-1">{children}</div>
      </div>
      {analise && (
        <JanelaDeAnalise conta={analise} periodoInicial={filtro.periodo} abrir={setAnalise} filtrar={(conta) => mudar({ q: conta, tipo: null })} />
      )}
    </>
  );
}
