import type { SituacaoDoServidor } from "@/lib/situacao";

/** Diz quando a tela pode estar incompleta. */
export function AvisoColeta({ situacao }: { situacao: SituacaoDoServidor[] }) {
  if (situacao.length === 0) {
    return <p className="mb-6 rounded-md border border-amber-500 bg-amber-50 p-3">Nenhum servidor cadastrado: ainda não há de onde receber eventos.</p>;
  }
  const comFalha = situacao.filter((s) => s.falhasDeColeta.length > 0);
  if (comFalha.length === 0) return null;
  return (
    <div role="status" className="mb-6 rounded-md border border-amber-500 bg-amber-50 p-3">
      <p className="font-medium">Esta lista pode estar incompleta.</p>
      <ul className="mt-1 list-disc pl-5">
        {comFalha.flatMap((s) =>
          s.falhasDeColeta.map((falha) => (
            <li key={`${s.id}-${falha}`}>
              <strong>{s.nome}:</strong> {falha}
            </li>
          )),
        )}
      </ul>
    </div>
  );
}
