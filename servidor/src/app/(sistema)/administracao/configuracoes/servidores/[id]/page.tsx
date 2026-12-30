import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Formulario } from "@/components/formulario";
import { Janela } from "@/components/janela";
import { Campo, Entrada, Secao, Titulo } from "@/components/ui";
import { obterBd } from "@/db";
import { servidores } from "@/db/schema";
import { exigir } from "@/lib/auth";
import { lerId } from "@/lib/ids";
import { acaoAlterarServidor, acaoTrocarToken } from "../../acoes";

export const metadata: Metadata = { title: "Servidor observado" };

export default async function PaginaServidorObservado({ params }: { params: Promise<{ id: string }> }) {
  await exigir("administrar");
  const id = lerId((await params).id);
  if (!id) notFound();
  const [servidor] = await obterBd().select({ nome: servidores.nome, ativo: servidores.ativo }).from(servidores).where(eq(servidores.id, id));
  if (!servidor) notFound();
  return (
    <>
      <Titulo voltar={{ endereco: "/administracao/configuracoes", rotulo: "Configurações" }}>{servidor.nome}</Titulo>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Secao titulo="Dados">
          <Formulario acao={acaoAlterarServidor.bind(null, id)} botao="Salvar">
            <Campo rotulo="Nome" ajuda="Mudar o nome aqui não mexe no Windows nem no agente.">
              <Entrada name="nome" defaultValue={servidor.nome} maxLength={100} autoComplete="off" required />
            </Campo>
            <div>
              <label className="flex min-h-10 items-center gap-2">
                <input type="checkbox" name="ativo" value="sim" defaultChecked={servidor.ativo} className="size-4 accent-acao" />
                Observar este servidor
              </label>
              <p className="text-[13px] text-suave">
                Desmarcado, ele sai do Painel e o Observador recusa o que o agente enviar. Os eventos já guardados continuam em Logs até o fim do prazo.
              </p>
            </div>
          </Formulario>
        </Secao>
        <Secao titulo="Token do agente">
          <p className="mb-4 text-suave">Troque se o token vazou ou se perdeu. Ele não pode ser visto de novo, só trocado.</p>
          <Janela botao="Trocar token" titulo={`Trocar o token de ${servidor.nome}?`} discreto>
            <p className="mb-5">
              O agente para de enviar na hora, até receber o token novo no Windows. Enquanto isso, os eventos esperam no log do próprio servidor.
            </p>
            <Formulario acao={acaoTrocarToken.bind(null, id)} botao="Trocar token" />
          </Janela>
        </Secao>
      </div>
    </>
  );
}
