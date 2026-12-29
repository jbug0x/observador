import { Campo, Selecao } from "@/components/ui";
import { PAPEIS, type Papel } from "@/db/schema";
import { DESCRICAO_PAPEIS } from "@/lib/papeis";

export function EscolhaPapel({ atual = "tecnico" }: { atual?: Papel }) {
  return (
    <Campo rotulo="Papel">
      <Selecao name="papel" defaultValue={atual}>
        {PAPEIS.map((papel) => (
          <option key={papel} value={papel}>
            {DESCRICAO_PAPEIS[papel].rotulo}: {DESCRICAO_PAPEIS[papel].descricao}
          </option>
        ))}
      </Selecao>
    </Campo>
  );
}
