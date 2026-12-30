import { Formulario } from "@/components/formulario";
import { Janela } from "@/components/janela";
import { Campo, Entrada, Secao, Selecao, Situacao, type Tom } from "@/components/ui";
import { obterBd } from "@/db";
import { listarAvisos, MAXIMO_DESTINATARIOS, situacaoDoAviso, TIPOS_DE_AVISO } from "@/lib/avisos";
import type { lerConfiguracoes } from "@/lib/configuracoes";
import { dataHora } from "@/lib/datas";
import { lerContaEmail, SEGURANCAS } from "@/lib/email";
import { acaoAvisos, acaoContaEmail, acaoRemoverContaEmail, acaoTestarAviso } from "./acoes";

type Conta = Awaited<ReturnType<typeof lerContaEmail>>;

const SITUACAO: Record<ReturnType<typeof situacaoDoAviso>, { tom: Tom; texto: string }> = {
  enviado: { tom: "ok", texto: "Enviado" },
  "na fila": { tom: "neutro", texto: "Na fila" },
  tentando: { tom: "alerta", texto: "Falhou, vai tentar de novo" },
  desistiu: { tom: "falha", texto: "Não enviado" },
};

function FormularioConta({ conta }: { conta: Conta }) {
  return (
    <Formulario acao={acaoContaEmail} botao="Salvar conta">
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo="Servidor de e-mail" ajuda="O endereço SMTP do seu provedor.">
          <Entrada name="servidor" defaultValue={conta?.servidor} placeholder="smtp.exemplo.local" autoCapitalize="none" spellCheck={false} autoComplete="off" required />
        </Campo>
        <Campo rotulo="Porta">
          <Entrada name="porta" type="number" min={1} max={65535} defaultValue={conta?.porta ?? 587} required />
        </Campo>
        <Campo rotulo="Proteção da conexão">
          <Selecao name="seguranca" defaultValue={conta?.seguranca ?? "starttls"}>
            {Object.entries(SEGURANCAS).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </Selecao>
        </Campo>
        <Campo rotulo="Remetente" ajuda="O endereço que aparece em “De”.">
          <Entrada name="remetente" type="email" defaultValue={conta?.remetente} placeholder="observador@exemplo.local" autoComplete="off" required />
        </Campo>
        <Campo rotulo="Usuário" ajuda="Costuma ser o próprio e-mail. Vazio se o servidor não pede senha.">
          <Entrada name="usuario" defaultValue={conta?.usuario} autoCapitalize="none" spellCheck={false} autoComplete="off" />
        </Campo>
        <Campo rotulo="Senha" ajuda={conta?.temSenha ? "Já há uma guardada. Preencha só para trocar." : "Alguns provedores pedem uma “senha de app”."}>
          <Entrada name="senha" type="password" autoComplete="new-password" />
        </Campo>
      </div>
    </Formulario>
  );
}

export async function Avisos({ atual }: { atual: Awaited<ReturnType<typeof lerConfiguracoes>> }) {
  const conta = await lerContaEmail(obterBd());
  if (!conta) {
    return (
      <Secao titulo="Avisos por e-mail" descricao="Informe a conta que vai enviar. Depois, escolha quem recebe." lado={<Situacao tom="neutro">Desligados</Situacao>}>
        <FormularioConta conta={null} />
      </Secao>
    );
  }
  const ultimos = await listarAvisos(obterBd());
  const ligado = atual.avisosPara.length > 0;
  return (
    <Secao titulo="Avisos por e-mail" lado={<Situacao tom={ligado ? "ok" : "neutro"}>{ligado ? "Ligados" : "Desligados"}</Situacao>}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-linha pb-4">
        <p className="wrap-anywhere">
          Enviados por <span className="font-medium">{conta.remetente}</span>
          <span className="block text-[13px] text-suave">
            {conta.servidor}, porta {conta.porta}
          </span>
        </p>
        <Janela botao="Mudar conta de e-mail" titulo="Conta de e-mail" discreto>
          <FormularioConta conta={conta} />
          <div className="mt-6 border-t border-linha pt-4">
            <p className="mb-3 text-suave">Remover apaga a senha guardada e desliga os avisos.</p>
            <Formulario acao={acaoRemoverContaEmail} botao="Remover conta" discreto />
          </div>
        </Janela>
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="space-y-4">
          <Formulario acao={acaoAvisos} botao="Salvar avisos">
            <Campo rotulo="Enviar para" ajuda={`Até ${MAXIMO_DESTINATARIOS} endereços, separados por vírgula. Vazio desliga os avisos. Os e-mails trazem nomes de contas e computadores.`}>
              <Entrada name="avisosPara" defaultValue={atual.avisosPara.join(", ")} placeholder="ti@exemplo.local" autoCapitalize="none" spellCheck={false} autoComplete="off" />
            </Campo>
            <fieldset>
              <legend className="mb-1 font-medium">Avisar quando houver</legend>
              <div className="space-y-2">
                {Object.entries(TIPOS_DE_AVISO).map(([nome, { rotulo, ajuda }]) => (
                  <label key={nome} className="flex cursor-pointer gap-2">
                    <input type="checkbox" name={nome} value="sim" defaultChecked={atual[nome as keyof typeof TIPOS_DE_AVISO]} className="mt-0.5 size-4 shrink-0 accent-acao" />
                    <span>
                      {rotulo}
                      <span className="block text-[13px] text-suave">{ajuda}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </Formulario>
        </div>
        <div className="min-w-0 space-y-4">
          <h3 className="font-medium">Últimos e-mails</h3>
          {ultimos.length === 0 ? (
            <p className="text-suave">Nenhum ainda.</p>
          ) : (
            <ul className="divide-y divide-linha border-y border-linha">
              {ultimos.map((a) => {
                const { tom, texto } = SITUACAO[situacaoDoAviso(a)];
                return (
                  <li key={a.id} className="space-y-0.5 py-2">
                    <div className="flex flex-wrap justify-between gap-x-4">
                      <Situacao tom={tom}>{texto}</Situacao>
                      <span className="text-suave">{dataHora(a.criadoEm)}</span>
                    </div>
                    <p className="wrap-anywhere">{a.assunto.replace("[Observador] ", "")}</p>
                    {a.erro && <p className="text-[13px] wrap-anywhere text-suave">{a.erro}</p>}
                  </li>
                );
              })}
            </ul>
          )}
          {ligado && <Formulario acao={acaoTestarAviso} botao="Enviar e-mail de teste" discreto />}
        </div>
      </div>
    </Secao>
  );
}
