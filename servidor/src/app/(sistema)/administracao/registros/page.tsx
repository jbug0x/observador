import type { Metadata } from "next";
import Link from "next/link";
import { Tabela, Titulo } from "@/components/ui";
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
      <Titulo descricao="Quem entrou no Observador e o que mudou. Estes registros não podem ser alterados pelo sistema.">
        Registros de acesso
      </Titulo>
      {linhas.length === 0 ? (
        <p>Nenhum registro.</p>
      ) : (
        <Tabela colunas={["Quando", "Quem", "Ação", "Detalhes", "Endereço"]}>
          {linhas.map((r) => (
            <tr key={r.id}>
              <td className="whitespace-nowrap">{dataHora(r.ocorridoEm)}</td>
              <td>{r.nome ? `${r.nome} (${r.login})` : "Não identificado"}</td>
              <td>{ACOES[r.acao as keyof typeof ACOES] ?? r.acao}</td>
              <td>
                {Object.entries(r.detalhes)
                  .map(([campo, valor]) => `${campo}: ${valor}`)
                  .join(", ")}
              </td>
              <td>{r.ip}</td>
            </tr>
          ))}
        </Tabela>
      )}
      <nav aria-label="Páginas" className="mt-4 flex gap-6">
        {antesDe && (
          <Link href="/administracao/registros" className="text-teal-900 underline">
            Mais recentes
          </Link>
        )}
        {temMais && (
          <Link href={`/administracao/registros?antes=${linhas.at(-1)!.id}`} className="text-teal-900 underline">
            Mais antigos
          </Link>
        )}
      </nav>
    </>
  );
}
