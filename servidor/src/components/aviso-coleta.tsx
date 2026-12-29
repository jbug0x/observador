import type { SituacaoDoServidor } from "@/lib/situacao";

/** Diz quando a tela pode estar incompleta. */
export function AvisoColeta({ situacao }: { situacao: SituacaoDoServidor[] }) {
  if (situacao.length === 0) {
    return <p className="mb-6 rounded-lg bg-fundo-alerta p-4 text-alerta">Nenhum servidor cadastrado: ainda não há de onde receber eventos.</p>;
  }
  const comFalha = situacao.filter((s) => s.falhasDeColeta.length > 0);
  if (comFalha.length === 0) return null;
  return (
    <div role="status" className="mb-6 rounded-lg bg-fundo-alerta p-4 text-alerta">
      <p className="font-medium">Esta tela pode estar incompleta.</p>
      <ul className="mt-1 list-disc pl-5">
        {comFalha.flatMap((s) =>
          s.falhasDeColeta.map((falha) => (
            <li key={`${s.id}-${falha}`}>
              <strong className="font-medium text-texto">{s.nome}:</strong> {falha}
            </li>
          )),
        )}
      </ul>
    </div>
  );
}
