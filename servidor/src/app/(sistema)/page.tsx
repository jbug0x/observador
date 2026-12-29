import type { Metadata } from "next";
import Link from "next/link";
import { Titulo } from "@/components/ui";
import { obterBd } from "@/db";
import { exigir } from "@/lib/auth";
import { totaisDoPainel } from "@/lib/bloqueios";
import { pode } from "@/lib/papeis";
import { inicioDoPeriodo } from "@/lib/periodos";
import { lerSituacao } from "@/lib/situacao";

export const metadata: Metadata = { title: "Painel" };

function Total({ valor, rotulo, href }: { valor: number; rotulo: string; href?: string }) {
  return (
    <div>
      <dt className="text-slate-600">{rotulo}</dt>
      <dd className="text-3xl font-semibold tabular-nums">
        {href ? (
          <Link href={href} prefetch={false} className="text-teal-900 underline underline-offset-4">
            {valor.toLocaleString("pt-BR")}
          </Link>
        ) : (
          valor.toLocaleString("pt-BR")
        )}
      </dd>
    </div>
  );
}

export default async function Painel() {
  const usuario = await exigir("painel");
  const desde = inicioDoPeriodo("24h");
  const [situacao, totais] = await Promise.all([lerSituacao(obterBd(), desde), totaisDoPainel(obterBd(), desde)]);
  const comFalha = situacao.filter((s) => s.falhasDeColeta.length > 0).length;
  const comAviso = situacao.filter((s) => s.avisos.length > 0).length;
  const veServidores = pode(usuario.papel, "servidores");
  return (
    <>
      <Titulo descricao="Resumo das últimas 24 horas.">Painel</Titulo>
      {situacao.length === 0 ? (
        <p>Nenhum servidor cadastrado ainda.</p>
      ) : (
        <>
          <dl className="mb-8 flex flex-wrap gap-x-14 gap-y-6">
            <Total valor={totais.bloqueios} rotulo="Contas bloqueadas" href={pode(usuario.papel, "bloqueios") ? "/bloqueios?periodo=24h" : undefined} />
            <Total valor={totais.falhas} rotulo="Falhas de login registradas" />
          </dl>
          {comFalha === 0 ? (
            <p>Todos os {situacao.length} servidores estão enviando dados normalmente.</p>
          ) : (
            <p className="font-medium text-red-800">
              Há problema na coleta em {comFalha} de {situacao.length} servidores. Os totais podem estar incompletos.
            </p>
          )}
          {comAviso > 0 && <p className="mt-1">Servidores que merecem atenção: {comAviso}.</p>}
          {veServidores && (comFalha > 0 || comAviso > 0) && (
            <p className="mt-2">
              <Link href="/servidores" className="text-teal-900 underline">
                Ver servidores
              </Link>
            </p>
          )}
        </>
      )}
    </>
  );
}
