import type { Bloqueio } from "@/lib/bloqueios";
import { dataHora } from "@/lib/datas";
import { Dado, Elo, Tabela } from "./ui";

export function ListaDeBloqueios({ bloqueios }: { bloqueios: Bloqueio[] }) {
  return (
    <Tabela colunas={["Quando", "Conta", "Computador de origem", "Visto por", "Desbloqueio manual"]}>
      {bloqueios.map((b) => (
        <tr key={b.chave}>
          <Dado>{dataHora(b.inicio)}</Dado>
          <td>
            <Elo href={`/bloqueios/${b.chave}`} prefetch={false} className="font-medium">
              {b.conta}
            </Elo>
          </td>
          <Dado>{b.maquina}</Dado>
          <Dado>{b.servidores.join(", ")}</Dado>
          <Dado vazio="Não registrado">{b.desbloqueio && dataHora(b.desbloqueio.em)}</Dado>
        </tr>
      ))}
    </Tabela>
  );
}
