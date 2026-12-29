import type { Metadata } from "next";
import { Titulo } from "@/components/ui";
import { obterBd } from "@/db";
import { exigir } from "@/lib/auth";
import { resumirServidores } from "@/lib/situacao";

export const metadata: Metadata = { title: "Painel" };

export default async function Painel() {
  await exigir("painel");
  const { total, enviando, semSinal } = await resumirServidores(obterBd());
  return (
    <>
      <Titulo>Painel</Titulo>
      {total === 0 ? (
        <p>Nenhum servidor cadastrado ainda.</p>
      ) : (
        <p>
          {enviando} de {total} {total === 1 ? "servidor está enviando" : "servidores estão enviando"} dados.
          {semSinal > 0 && (
            <strong className="mt-2 block text-red-800">
              {semSinal} sem sinal há mais de 5 minutos. O que ocorrer {semSinal === 1 ? "nele" : "neles"} pode não aparecer aqui.
            </strong>
          )}
        </p>
      )}
    </>
  );
}
