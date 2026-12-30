# Uso

Guia das telas e das tarefas mais comuns. Dentro do sistema, o menu **Ajuda** traz um resumo, só com os assuntos do seu papel.

## Entrar

Um administrador cria o seu usuário e passa uma senha temporária, trocada no primeiro acesso. Se a sua conta foi importada do AD, use o login e a senha do Windows.

Em **Sua conta** (clique no seu nome) ficam a troca de senha e o tema: claro, escuro ou igual ao do computador. O tema vale só para aquele navegador.

## Telas

| Tela | Para quê | Quem vê |
|---|---|---|
| **Painel** | Acompanhar agora: servidores, log ao vivo, bloqueios e falhas | Todos. O papel Consulta vê só os totais |
| **Logs** | Procurar no histórico, salvar filtros e exportar | Técnico, Auditor e Administrador. Só os dois últimos exportam |
| **Servidores** | Processador, memória, discos, serviços e o log de cada um | Técnico, Auditor e Administrador |
| **Registros de acesso** | Quem entrou no Observador e o que mudou | Auditor e Administrador |
| **Usuários** | Criar, importar do AD, mudar papel, desativar e remover | Administrador |
| **Configurações** | Servidores observados, prazos e avisos | Administrador |
| **Ajuda** | Explicações e significado dos erros | Todos |

As alterações em contas, grupos e políticas aparecem nos logs só para Auditor e Administrador. A tabela completa de permissões está na [arquitetura](arquitetura.md#8-acesso).

## Tarefas comuns

### Descobrir por que uma conta bloqueia

1. No **Painel**, clique na conta em **Contas bloqueadas** ou em **Contas com mais falhas**. Também dá para clicar em uma linha do log e em **Analisar**.
2. Leia **O que parece ser** e siga a lista do que conferir.
3. Veja de onde vêm as tentativas. Na maioria das vezes é uma senha antiga salva em um celular, unidade de rede, tarefa agendada ou serviço.

A leitura é uma indicação, não uma certeza. O desbloqueio continua sendo feito no AD.

### Procurar no histórico

Em **Logs**, combine período, tipo, conta, origem, servidor, motivo, caminho e número do evento. O evento precisa atender a tudo o que foi preenchido.

- **Salvar filtro** guarda a busca, só para você.
- O filtro fica no endereço da página, que pode ser enviado a alguém da equipe.
- **Exportar planilha** gera um CSV com até 50 mil eventos, dos mais recentes. Cada exportação fica registrada. O arquivo contém dados pessoais: guarde e compartilhe com cuidado.

### Observar um novo servidor

1. Em **Configurações**, clique em **Cadastrar servidor** e copie o token. Ele só aparece uma vez.
2. No Windows, instale o agente, como descrito na [instalação](instalacao.md#6-instalar-o-agente).
3. Em até um minuto, o primeiro sinal aparece em **Servidores**.

Perdeu o token? Abra o servidor em **Configurações** e use **Trocar token**. O anterior deixa de valer na hora. Depois, [grave o novo no Windows](instalacao.md#trocar-o-token).

### Parar de observar um servidor

Em **Configurações**, abra o servidor e desmarque **Observar este servidor**. Os eventos dele continuam em **Logs** até o fim do prazo. Remova também o [agente do Windows](instalacao.md#remover-o-agente).

### Receber avisos por e-mail

1. Em **Configurações**, informe a conta que envia os avisos. Veja os detalhes na [configuração](configuracao.md#avisos-por-e-mail).
2. Informe quem recebe e o que deve avisar.
3. Salve e clique em **Enviar e-mail de teste**. Em um minuto, recarregue a página e veja o resultado em **Últimos e-mails**.

Uma conta que bloqueia sem parar avisa no máximo uma vez por hora. Um servidor avisa quando para e quando volta. O que acontece ao mesmo tempo chega em um só e-mail.

Se o próprio Observador parar, nenhum aviso é enviado.

## Servidores de impressão e de arquivos

Com o perfil certo no agente, a página do servidor começa pelo que importa na função dele:

- **Impressão:** situação do spooler e falhas das últimas 24 horas, por impressora.
- **Arquivos:** espaço de cada disco e erros de disco dos últimos 7 dias.

Os detalhes ficam no log da mesma página, no tipo **Sistema**. Para mudar o perfil, veja a [configuração](configuracao.md#agente-agenteyaml).

## Situação dos servidores

| Situação | O que quer dizer |
|---|---|
| Normal | Os dados chegam e nada pede atenção |
| Atenção | Disco com pouco espaço, serviço parado ou log prestes a parar de gravar |
| Problema na coleta | Agente sem sinal, log que não pode ser lido, log cheio ou eventos perdidos |

Com problema na coleta, um painel vazio não quer dizer que nada aconteceu.
