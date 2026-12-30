"use client";

import { useState } from "react";
import { COOKIE_TEMA, TEMAS, type Tema } from "@/lib/tema";

const UM_ANO_S = 365 * 24 * 60 * 60;

/** Vale para este navegador. */
export function EscolhaTema({ atual }: { atual: Tema }) {
  const [tema, setTema] = useState(atual);
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Tema</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        {(Object.keys(TEMAS) as Tema[]).map((t) => (
          <label key={t} className="flex min-h-10 cursor-pointer items-center gap-2">
            <input
              type="radio"
              name="tema"
              checked={t === tema}
              onChange={() => {
                document.cookie = `${COOKIE_TEMA}=${t}; path=/; max-age=${UM_ANO_S}; samesite=lax`;
                document.documentElement.dataset.tema = t;
                setTema(t);
              }}
              className="size-4 accent-acao"
            />
            {TEMAS[t]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
