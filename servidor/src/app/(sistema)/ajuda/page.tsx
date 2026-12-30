import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Dado, Elo, QUADRO, Tabela, Titulo } from "@/components/ui";
import { obterBd } from "@/db";
import { PAPEIS } from "@/db/schema";
import { exigir } from "@/lib/auth";
import { lerConfiguracoes } from "@/lib/configuracoes";
import { MOTIVOS_DE_FALHA } from "@/lib/explicacoes";
import { MAXIMO_EXPORTADO } from "@/lib/exportar";
import { explicarMotivo } from "@/lib/leitura";
import { DESCRICAO_PAPEIS, pode, type Permissao } from "@/lib/papeis";
import { SESSAO_AD_HORAS } from "@/lib/sessoes";

export const metadata: Metadata = { title: "Ajuda" };

const Lista = ({ children }: { children: ReactNode }) => <ul className="list-disc space-y-1.5 pl-5">{children}</ul>;
const Subtitulo = ({ children }: { children: ReactNode }) => <h3 className="pt-1 font-semibold">{children}</h3>;

const CAMINHOS: [string, string][] = [
  ["Kerberos", "O caminho comum de um computador do domínio: entrar no Windows, abrir pastas e sistemas da rede."],
  ["NTLM", "O caminho mais antigo. Aparece quando o Kerberos não pode ser usado, por exemplo ao acessar um servidor pelo IP."],
  ["LDAP", "Um sistema ligado ao AD conferiu a senha. A origem é o servidor do sistema, e não o aparelho da pessoa."],
  ["RADIUS", "Wi-Fi ou VPN. O Windows não informa qual aparelho tentou."],
  ["Tela do próprio servidor", "Alguém entrou direto no servidor, no local ou por área de trabalho remota."],
];

type Assunto = { id: string; titulo: string; permissao: Permissao; conteudo: ReactNode };

function assuntos({ retencaoDias, semSinalMinutos, discoLivreMinimo, sessaoHoras }: Awaited<ReturnType<typeof lerConfiguracoes>>): Assunto[] {
  return [
    {
      id: "painel",
      titulo: "Painel",
      permissao: "painel",
      conteudo: (
        <>
          <p>
            Mostra o que está acontecendo agora. A tela se atualiza sozinha: um evento costuma aparecer 1 ou 2 segundos depois de o Windows gravá-lo. O
            que você vê depende do seu papel.
          </p>
          <Lista>
            <li>
              <strong>Servidor</strong> e <strong>período</strong>, no alto, mudam os totais de bloqueios e falhas.
            </li>
            <li>
              No <strong>log ao vivo</strong>, escolha um tipo ou digite parte de uma conta, computador ou IP. Clique em uma linha para ver os detalhes.
            </li>
            <li>O período não muda o log ao vivo, que mostra sempre os eventos mais recentes.</li>
            <li>Se aparecer “Reconectando”, a tela perdeu contato com o Observador e tenta de novo sozinha.</li>
          </Lista>
        </>
      ),
    },
    {
      id: "analise",
      titulo: "Descobrir por que uma conta falha ou bloqueia",
      permissao: "bloqueios",
      conteudo: (
        <>
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>No Painel, clique na conta em “Contas bloqueadas” ou em “Contas com mais falhas”.</li>
            <li>Leia “O que parece ser”. O sistema compara horários, origens e logins certos para dizer se parece uma pessoa ou um programa.</li>
            <li>Siga a lista do que conferir, começando pela origem que mais se repete.</li>
          </ol>
          <p>
            O caso mais comum é uma <strong>senha antiga salva</strong> em um celular, unidade de rede, tarefa agendada ou serviço. Ela continua tentando
            sozinha depois que a pessoa troca a senha.
          </p>
          <p>A leitura é uma indicação, e não uma certeza. O Observador não desbloqueia contas: isso continua sendo feito no AD.</p>
        </>
      ),
    },
    {
      id: "logs",
      titulo: "Logs",
      permissao: "bloqueios",
      conteudo: (
        <>
          <p>Procura em todo o histórico guardado, hoje de {retencaoDias} dias. As condições se somam: o evento precisa atender a todas.</p>
          <Lista>
            <li>
              <strong>Salvar filtro</strong> guarda a busca para você usar de novo. Só você vê os seus.
            </li>
            <li>Para mandar uma busca a alguém da equipe, copie o endereço da página.</li>
            <li>
              <strong>Exportar planilha</strong> gera um arquivo que abre no Excel, com até {MAXIMO_EXPORTADO.toLocaleString("pt-BR")} eventos. Só aparece para
              auditores e administradores, e cada exportação fica registrada.
            </li>
            <li>
              A quantidade de logins certos não é um total. Para não sobrecarregar, a mesma conta, do mesmo lugar e pelo mesmo caminho, é registrada no
              máximo uma vez a cada 5 minutos.
            </li>
          </Lista>
        </>
      ),
    },
    {
      id: "motivos",
      titulo: "Motivos de falha",
      permissao: "bloqueios",
      conteudo: (
        <Tabela colunas={["Motivo", "O que quer dizer"]}>
          {MOTIVOS_DE_FALHA.map((m) => (
            <tr key={m}>
              <td className="font-medium whitespace-normal!">{m}</td>
              <Dado>{explicarMotivo(m)}</Dado>
            </tr>
          ))}
        </Tabela>
      ),
    },
    {
      id: "caminhos",
      titulo: "Caminhos do login",
      permissao: "bloqueios",
      conteudo: (
        <Tabela colunas={["Caminho", "O que quer dizer"]}>
          {CAMINHOS.map(([nome, texto]) => (
            <tr key={nome}>
              <td className="font-medium whitespace-normal!">{nome}</td>
              <td>{texto}</td>
            </tr>
          ))}
        </Tabela>
      ),
    },
    {
      id: "servidores",
      titulo: "Servidores",
      permissao: "servidores",
      conteudo: (
        <>
          <p>Mostra processador, memória, discos e serviços de cada servidor. A situação resume o que foi encontrado:</p>
          <Lista>
            <li>
              <strong>Normal:</strong> os dados chegam e nada pede atenção.
            </li>
            <li>
              <strong>Atenção:</strong> por exemplo, um disco com menos de {discoLivreMinimo}% livre ou um serviço parado.
            </li>
            <li>
              <strong>Problema na coleta:</strong> os eventos podem não estar chegando. É o caso de um agente há mais de {semSinalMinutos} minutos sem sinal.
            </li>
          </Lista>
          <Subtitulo>Impressão e arquivos</Subtitulo>
          <p>
            Nos servidores de impressão, a página começa pelo spooler e pelas falhas de cada impressora. Nos de arquivos, pelo espaço e pelos erros de disco. O
            nome dos documentos impressos não é coletado, nem quem abre ou apaga arquivos.
          </p>
          <Subtitulo>Agente sem sinal</Subtitulo>
          <p>
            Confira se o servidor está ligado e se o serviço <strong>Observador</strong> está em execução nele. Enquanto isso, os eventos esperam no log do
            Windows e são enviados quando a conexão volta, desde que ainda caibam lá.
          </p>
        </>
      ),
    },
    {
      id: "papeis",
      titulo: "Papéis e acesso",
      permissao: "painel",
      conteudo: (
        <>
          <Tabela colunas={["Papel", "O que pode"]}>
            {PAPEIS.map((p) => (
              <tr key={p}>
                <td className="font-medium">{DESCRICAO_PAPEIS[p].rotulo}</td>
                <td>{DESCRICAO_PAPEIS[p].descricao}</td>
              </tr>
            ))}
          </Tabela>
          <p>
            A sessão dura {sessaoHoras} {sessaoHoras === 1 ? "hora" : "horas"}
            {sessaoHoras > SESSAO_AD_HORAS && `, ou ${SESSAO_AD_HORAS} para quem entra com a senha do Windows`}. Senha, papel e tema estão em{" "}
            <Elo href="/conta">Sua conta</Elo>. Só um administrador muda o papel de alguém.
          </p>
        </>
      ),
    },
    {
      id: "registros",
      titulo: "Registros de acesso",
      permissao: "registros",
      conteudo: (
        <p>
          Guardam entradas, tentativas recusadas, exportações e mudanças em usuários, servidores e configurações. Abrir uma tela não é registrado. O sistema
          não oferece forma de editar nem apagar esses registros.
        </p>
      ),
    },
    {
      id: "configuracoes",
      titulo: "Configurações",
      permissao: "administrar",
      conteudo: (
        <>
          <Subtitulo>Observar um novo servidor</Subtitulo>
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>
              Em <Elo href="/administracao/configuracoes">Configurações</Elo>, cadastre o servidor e copie o token. Ele só aparece uma vez.
            </li>
            <li>No Windows, instale o agente como administrador e cole o token quando ele pedir.</li>
            <li>Em até um minuto, o servidor manda o primeiro sinal.</li>
          </ol>
          <Subtitulo>Avisos por e-mail</Subtitulo>
          <p>
            Avisam sobre contas bloqueadas, servidores sem sinal ou com problema na coleta e logs apagados ou desligamentos inesperados. Várias coisas ao
            mesmo tempo chegam em um só e-mail. Se o envio falhar, o Observador tenta de novo por um dia, e o motivo aparece em “Últimos e-mails”.
          </p>
          <p>Se o próprio Observador parar, nenhum aviso é enviado.</p>
          <Subtitulo>Prazo dos eventos</Subtitulo>
          <p>
            Diminuir o prazo apaga de vez os eventos mais antigos. Aumentar não recupera o que já foi apagado. Um prazo maior ocupa mais disco no servidor do
            Observador.
          </p>
          <Subtitulo>Tirar um servidor</Subtitulo>
          <p>
            Desmarque “Observar este servidor”. Ele sai do Painel, mas os eventos já guardados continuam em Logs. Desinstale também o agente no Windows, para
            ele parar de tentar enviar.
          </p>
        </>
      ),
    },
    {
      id: "limites",
      titulo: "O que o Observador não faz",
      permissao: "painel",
      conteudo: (
        <Lista>
          <li>Não altera nada nos servidores nem no AD. Só lê e mostra.</li>
          <li>Não vê senhas, nem as certas nem as erradas. O Windows não as grava no log.</li>
          <li>Não mostra o que o Windows não registrou. A auditoria precisa estar ligada nos servidores.</li>
        </Lista>
      ),
    },
  ];
}

export default async function PaginaAjuda() {
  const { papel } = await exigir("painel");
  const visiveis = assuntos(await lerConfiguracoes(obterBd())).filter((a) => pode(papel, a.permissao));
  return (
    <>
      <Titulo>Ajuda</Titulo>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <nav aria-label="Assuntos" className={`${QUADRO} p-2 lg:sticky lg:top-6`}>
          <ul>
            {visiveis.map((a) => (
              <li key={a.id}>
                <a href={`#${a.id}`} className="flex min-h-9 items-center rounded px-2 py-1 hover:bg-realce">
                  {a.titulo}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="max-w-3xl min-w-0 space-y-8 text-[15px] leading-relaxed">
          {visiveis.map((a) => (
            <section key={a.id} id={a.id} aria-labelledby={`t-${a.id}`} className="scroll-mt-6 space-y-3">
              <h2 id={`t-${a.id}`} className="text-lg font-semibold">
                {a.titulo}
              </h2>
              {a.conteudo}
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
