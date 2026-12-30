"use client";

import { useState } from "react";
import { Campo, Entrada } from "@/components/ui";

/** Pede confirmação quando o novo prazo apaga eventos. */
export function Retencao({ atual, min, max }: { atual: number; min: number; max: number }) {
  const [dias, setDias] = useState(String(atual));
  const vaiApagar = dias !== "" && Number(dias) >= min && Number(dias) < atual;
  return (
    <>
      <Campo rotulo="Guardar eventos por (dias)" ajuda={`De ${min} a ${max}. Depois desse prazo, os eventos são apagados.`}>
        <Entrada name="retencaoDias" type="number" min={min} max={max} required value={dias} onChange={(e) => setDias(e.target.value)} />
      </Campo>
      {vaiApagar && (
        <label className="flex cursor-pointer gap-2.5 rounded border border-alerta bg-fundo-alerta p-3 sm:col-span-2">
          <input type="checkbox" name="confirmar" value="sim" required className="mt-0.5 size-4 shrink-0 accent-acao" />
          <span>
            Entendo que os eventos com mais de {dias} dias serão apagados de vez, em até uma hora. Aumentar o prazo depois não os traz de volta.
          </span>
        </label>
      )}
    </>
  );
}
