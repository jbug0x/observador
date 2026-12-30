"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { BOTAO_DISCRETO, BOTAO_PRINCIPAL, Campo, Entrada, QUADRO, Selecao } from "@/components/ui";
import { ESCOLHER, escreverFiltro, lerFiltroDoLog, TIPOS, type FiltroDoLog } from "@/lib/busca";
import type { TipoDeEvento } from "@/lib/eventos";
import { MOTIVOS_DE_FALHA, VIAS } from "@/lib/explicacoes";
import { PERIODOS } from "@/lib/periodos";

export function Filtros({ filtro, tipos, servidores }: { filtro: FiltroDoLog; tipos: TipoDeEvento[]; servidores: { id: number; nome: string }[] }) {
  const { push, refresh } = useRouter();
  const [buscando, iniciar] = useTransition();
  const [periodo, setPeriodo] = useState<string>(filtro.periodo);
  return (
    <form
      action="/logs"
      onSubmit={(e) => {
        e.preventDefault();
        const dados = new URLSearchParams([...new FormData(e.currentTarget)].map(([nome, valor]) => [nome, String(valor)]));
        const consulta = escreverFiltro(lerFiltroDoLog(dados));
        // Buscar de novo com o mesmo filtro traz o que chegou desde então.
        iniciar(() => (consulta === escreverFiltro(filtro) ? refresh() : push(`/logs?${consulta}`)));
      }}
      className={`${QUADRO} space-y-4 p-4`}
    >
      <fieldset>
        <legend className="mb-1 font-medium">Tipo</legend>
        <div className="flex flex-wrap gap-x-5">
          {tipos.map((t) => (
            <label key={t} className="flex min-h-10 cursor-pointer items-center gap-2 sm:min-h-8">
              <input type="checkbox" name="tipo" value={t} defaultChecked={filtro.tipos.includes(t)} className="size-4 accent-acao" />
              {TIPOS[t]}
            </label>
          ))}
        </div>
        <p className="mt-0.5 text-[13px] text-suave">Sem nenhum marcado, mostra todos.</p>
      </fieldset>

      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-4">
        <Campo rotulo="Período">
          <Selecao name="periodo" value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
            {Object.entries(PERIODOS).map(([valor, { rotulo }]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
            <option value={ESCOLHER}>Escolher datas</option>
          </Selecao>
        </Campo>
        {periodo === ESCOLHER && (
          <>
            <Campo rotulo="De">
              <Entrada type="datetime-local" name="de" defaultValue={filtro.de} />
            </Campo>
            <Campo rotulo="Até">
              <Entrada type="datetime-local" name="ate" defaultValue={filtro.ate} />
            </Campo>
          </>
        )}
        <Campo rotulo="Conta">
          <Entrada name="conta" defaultValue={filtro.conta} placeholder="Parte do nome" maxLength={100} autoComplete="off" />
        </Campo>
        <Campo rotulo="Computador ou IP">
          <Entrada name="origem" defaultValue={filtro.origem} placeholder="De onde veio" maxLength={100} autoComplete="off" />
        </Campo>
        <Campo rotulo="Servidor">
          <Selecao name="servidor" defaultValue={filtro.servidor ?? ""}>
            <option value="">Todos</option>
            {servidores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </Selecao>
        </Campo>
        <Campo rotulo="Motivo da falha">
          <Selecao name="motivo" defaultValue={filtro.motivo}>
            <option value="">Qualquer um</option>
            {MOTIVOS_DE_FALHA.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </Selecao>
        </Campo>
        <Campo rotulo="Caminho do login">
          <Selecao name="via" defaultValue={filtro.via}>
            <option value="">Qualquer um</option>
            {Object.entries(VIAS).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </Selecao>
        </Campo>
        <Campo rotulo="Número do evento">
          <Entrada name="evento" defaultValue={filtro.evento ?? ""} placeholder="4625" inputMode="numeric" pattern="[0-9]*" maxLength={5} autoComplete="off" />
        </Campo>
      </div>

      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={buscando} className={BOTAO_PRINCIPAL}>
          {buscando ? "Buscando…" : "Filtrar"}
        </button>
        <button type="button" className={BOTAO_DISCRETO} onClick={() => iniciar(() => push("/logs"))}>
          Limpar
        </button>
      </div>
    </form>
  );
}
