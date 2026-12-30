"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { BOTAO_DISCRETO, BOTAO_PRINCIPAL, Campo, Entrada, Selecao } from "@/components/ui";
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
      className="space-y-5 rounded-xl bg-cartao p-5"
    >
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Tipo</legend>
        <div className="flex flex-wrap gap-2">
          {tipos.map((t) => (
            <label key={t} className="cursor-pointer">
              <input type="checkbox" name="tipo" value={t} defaultChecked={filtro.tipos.includes(t)} className="peer sr-only" />
              <span className="flex min-h-10 items-center rounded-full border border-controle px-4 text-sm peer-checked:border-ok peer-checked:bg-ok peer-checked:text-sobre-ok peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ok hover:bg-realce">
                {TIPOS[t]}
              </span>
            </label>
          ))}
        </div>
        <p className="mt-1.5 text-sm text-suave">Sem nenhum marcado, mostra todos.</p>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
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
