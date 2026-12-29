import { PAPEIS, type Papel } from "@/db/schema";
import { DESCRICAO_PAPEIS } from "@/lib/papeis";

export function EscolhaPapel({ atual = "tecnico" }: { atual?: Papel }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Papel</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {PAPEIS.map((papel) => (
          <label
            key={papel}
            className="flex cursor-pointer gap-3 rounded-lg border border-linha p-3 hover:bg-realce has-checked:border-ok has-checked:bg-ok/10"
          >
            <input type="radio" name="papel" value={papel} defaultChecked={papel === atual} className="mt-0.5 size-4 shrink-0 accent-ok" />
            <span>
              <span className="block font-medium">{DESCRICAO_PAPEIS[papel].rotulo}</span>
              <span className="block text-sm text-suave">{DESCRICAO_PAPEIS[papel].descricao}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
