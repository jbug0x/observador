import type { Metadata } from "next";
import { Formulario } from "@/components/formulario";
import { Janela } from "@/components/janela";
import { Campo, Dado, Elo, Entrada, Secao, Situacao, Tabela, Titulo } from "@/components/ui";
import { obterBd } from "@/db";
import { adConfigurado } from "@/lib/ad";
import { exigir } from "@/lib/auth";
import { lerConfiguracoes, LIMITES, type CampoNumerico } from "@/lib/configuracoes";
import { dataHora, FUSO } from "@/lib/datas";
import { listarServidores } from "@/lib/servidores";
import { SESSAO_AD_HORAS } from "@/lib/sessoes";
import { acaoConfigurar, acaoCriarServidor } from "./acoes";
import { Avisos } from "./avisos";
import { Retencao } from "./retencao";

export const metadata: Metadata = { title: "Configurações" };

export default async function PaginaConfiguracoes() {
  await exigir("administrar");
  const bd = obterBd();
  const [atual, servidores] = await Promise.all([lerConfiguracoes(bd), listarServidores(bd)]);
  const campo = (nome: CampoNumerico, ajuda: string) => {
    const { rotulo, unidade, min, max } = LIMITES[nome];
    return (
      <Campo rotulo={`${rotulo} (${unidade})`} ajuda={`De ${min} a ${max}. ${ajuda}`}>
        <Entrada name={nome} type="number" min={min} max={max} defaultValue={atual[nome]} required />
      </Campo>
    );
  };
  return (
    <>
      <Titulo ajuda="configuracoes" descricao="Valem para todos. Cada mudança fica nos registros de acesso.">
        Configurações
      </Titulo>
      <div className="grid grid-cols-1 gap-6 *:min-w-0">
        <section>
          <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-semibold">Servidores observados</h2>
              <p className="text-suave">Cada servidor Windows tem o seu token, usado na instalação do agente.</p>
            </div>
            <Janela botao="Cadastrar servidor" titulo="Cadastrar servidor">
              <Formulario acao={acaoCriarServidor} botao="Cadastrar">
                <Campo rotulo="Nome" ajuda="Como ele aparece nas telas. Pode ser o nome do computador.">
                  <Entrada name="nome" maxLength={100} autoComplete="off" required />
                </Campo>
              </Formulario>
            </Janela>
          </div>
          {servidores.length === 0 ? (
            <p className="text-suave">Nenhum servidor cadastrado.</p>
          ) : (
            <Tabela colunas={["Nome", "Situação", "Agente", "Último sinal"]}>
              {servidores.map((s) => (
                <tr key={s.id}>
                  <td>
                    <Elo href={`/administracao/configuracoes/servidores/${s.id}`} className="font-medium text-acao">
                      {s.nome}
                    </Elo>
                  </td>
                  <td>
                    <Situacao tom={s.ativo ? "ok" : "neutro"}>{s.ativo ? "Observado" : "Desativado"}</Situacao>
                  </td>
                  <Dado vazio="Ainda não instalado">{s.versao && `Versão ${s.versao}`}</Dado>
                  <Dado vazio="Nunca enviou">{s.ultimoSinalEm && dataHora(s.ultimoSinalEm)}</Dado>
                </tr>
              ))}
            </Tabela>
          )}
        </section>

        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <Secao titulo="Geral">
            <Formulario acao={acaoConfigurar} botao="Salvar">
              <div className="grid gap-4 sm:grid-cols-2">
                <Campo rotulo="Nome da organização" ajuda="Aparece no menu e na tela de entrada, que qualquer pessoa da rede pode abrir. Pode ficar vazio.">
                  <Entrada name="nomeOrganizacao" maxLength={60} defaultValue={atual.nomeOrganizacao} autoComplete="off" />
                </Campo>
                {campo("sessaoHoras", `Vale na próxima entrada. Quem usa a senha do Windows fica no máximo ${SESSAO_AD_HORAS}.`)}
                {campo("semSinalMinutos", "O agente manda um sinal por minuto.")}
                {campo("discoLivreMinimo", "Abaixo disso, o disco vira aviso.")}
                <Retencao key={atual.retencaoDias} atual={atual.retencaoDias} min={LIMITES.retencaoDias.min} max={LIMITES.retencaoDias.max} />
              </div>
            </Formulario>
          </Secao>
          <Secao titulo="Definido na instalação" descricao="Só muda no arquivo .env, no servidor.">
            <dl className="space-y-3">
              <div>
                <dt className="text-suave">Fuso horário</dt>
                <dd>{FUSO}</dd>
              </div>
              <div>
                <dt className="text-suave">Entrar com a senha do Windows</dt>
                <dd>{adConfigurado() ? "Ligado" : "Desligado"}</dd>
              </div>
            </dl>
          </Secao>
        </div>

        <Avisos atual={atual} />
      </div>
    </>
  );
}
