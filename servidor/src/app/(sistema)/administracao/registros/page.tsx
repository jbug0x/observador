import type { Metadata } from "next";
import { Dado, Elo, Tabela, Titulo } from "@/components/ui";
import { obterBd } from "@/db";
import { exigir } from "@/lib/auth";
import { dataHora } from "@/lib/datas";
import { lerId } from "@/lib/ids";
import { ACOES, listarRegistros } from "@/lib/registros";

export const metadata: Metadata = { title: "Registros de acesso" };

type Busca = Promise<Record<string, string | string[] | undefined>>;

export default async function PaginaRegistros({ searchParams }: { searchParams: Busca }) {
  await exigir("registros");
  const antesDe = lerId((await searchParams).antes, Number.MAX_SAFE_INTEGER) ?? undefined;
  const { linhas, temMais } = await listarRegistros(obterBd(), { antesDe });
  return (
    <>
      <Titulo ajuda="registros" descricao="Quem entrou no Observador e o que mudou. Estes registros não podem ser alterados pelo sistema.">
        Registros de acesso
      </Titulo>
      {linhas.length === 0 ? (
        <p>Nenhum registro.</p>
      ) : (
        <Tabela colunas={["Quando", "Quem", "Ação", "Detalhes", "Endereço"]}>
          {linhas.map((r) => (
            <tr key={r.id}>
              <Dado>{dataHora(r.ocorridoEm)}</Dado>
              <td>{r.nome ? `${r.nome} (${r.login}${r.removidoEm ? ", removido" : ""})` : "Não identificado"}</td>
              <td>{ACOES[r.acao as keyof typeof ACOES] ?? r.acao}</td>
              <td>
                {Object.entries(r.detalhes)
                  .map(([campo, valor]) => `${campo}: ${valor}`)
                  .join(", ")}
              </td>
              <Dado>{r.ip}</Dado>
            </tr>
          ))}
        </Tabela>
      )}
      <nav aria-label="Páginas" className="mt-4 flex gap-6">
        {antesDe && (
          <Elo href="/administracao/registros">Mais recentes</Elo>
        )}
        {temMais && (
          <Elo href={`/administracao/registros?antes=${linhas.at(-1)!.id}`}>Mais antigos</Elo>
        )}
      </nav>
    </>
  );
}
