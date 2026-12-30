# Arquitetura do Observador

**Situação:** em uso com controladores de domínio Windows Server 2025. Estão prontos a coleta, o login (próprio e pelo AD), os papéis, os registros de acesso, o painel ao vivo, a análise de contas, a busca com exportação, a saúde dos servidores, as configurações, a ajuda e os avisos por e-mail. Faltam as ocorrências de auditoria, os grupos vigiados e a replicação do AD.

O Observador reúne os eventos importantes de servidores Windows e os mostra de forma simples, em português. O foco inicial são os controladores de domínio (DCs) do Active Directory, mas o agente serve a qualquer Windows Server. Ele deve responder rapidamente:

1. Quem foi bloqueado, quando e a partir de qual máquina?
2. Onde estão ocorrendo falhas de senha?
3. Quem alterou contas e grupos, principalmente os privilegiados?
4. Aconteceu algo grave, como um log apagado ou um serviço novo?
5. Os servidores estão saudáveis e enviando dados?

## 1. Escopo

**Primeira versão:** um ou mais servidores Windows, com ou sem domínio, coleta de eventos, bloqueios, auditoria de contas e grupos, saúde dos servidores, login com papéis e retenção configurável.

**Depois:** avisos por webhook, relatórios agendados, vários domínios.

**Fora do escopo:**

- Alterar o AD, inclusive desbloquear contas ou trocar senhas. É uma decisão definitiva, não uma pendência.
- Executar comandos nos DCs.
- Coletar conteúdo de arquivos, telas, teclas ou senhas.
- Substituir um SIEM. Para correlação ampla entre muitos sistemas, existem Wazuh e Graylog.

**Princípios:**

- **Só observa.** O Observador nunca interfere no AD: não desbloqueia, não altera e não executa nada nele.
- **Nada específico de uma organização no código.** Domínio, servidores, nomes e regras são configuração, descrita em [configuracao.md](configuracao.md).
- **Nada pronto sem documentação.** Uma mudança só é aceita com a documentação correspondente (seção 12).
- Funciona em servidor sem internet: nada de CDN, fontes externas, telemetria ou consulta a serviços de terceiros.
- O AD nunca depende do Observador. Se o Observador parar, o AD não percebe.

## 2. Visão geral

```
 DC 1: agente ──┐
                ├── HTTPS ──> proxy ──> app ──> Postgres <── worker
 DC 2: agente ──┘               ^
                                └── navegador da equipe
```

| Parte | Tecnologia | Função |
|---|---|---|
| **agente** | Go, serviço do Windows | Lê eventos e saúde do DC e envia |
| **proxy** | Caddy | HTTPS, única porta publicada |
| **app** | Next.js, TypeScript, Drizzle | Telas, login e recebimento dos dados |
| **worker** | Mesma base de código do app | Retenção, partições do banco e avisos por e-mail. |
| **db** | Postgres 17 | Armazenamento, sem porta publicada |
| **migrar** | Mesma base de código do app | Aplica as migrações e encerra |

O compose tem nome, rede, volumes e banco próprios, e pode dividir a máquina com outros sistemas. A porta é definida no `.env`.

**Licença:** AGPL-3.0. Toda dependência precisa ter licença compatível.

### Decisões principais

| Decisão | Motivo | Custo |
|---|---|---|
| Agente no DC, em vez de leitura remota (WinRM) | Não guarda credencial do domínio no contêiner nem abre porta no DC | Há um programa a mais no DC |
| Go no agente | Um único `.exe`, sem instalar runtime | Duas linguagens no repositório |
| Postgres, em vez de Elasticsearch/OpenSearch | Leve e fácil de manter | Busca textual menos poderosa |
| O próprio log do Windows como fila | Dispensa cópia dos eventos em disco no DC | Depende do tamanho do log (seção 3) |

## 3. Agente

### Regras de segurança

1. **Só lê e envia.** O servidor não consegue mandar comandos. A resposta apenas confirma o recebimento.
2. **Não abre porta.** Só faz conexões de saída para o endereço configurado.
3. **Não é administrador.** Usa uma conta de serviço gerenciada (gMSA), membro de *Leitores de Log de Eventos* (`S-1-5-32-573`).
4. **Só envia o que está na lista.** Eventos e campos fora da seção 4 não saem do DC.
5. **Confere o certificado** do servidor. Não existe opção de ignorar erro de TLS.
6. **Não se atualiza sozinho.** Cada versão é instalada por uma pessoa e publicada com hash SHA-256.
7. **Tem limites** de CPU, memória e tamanho de envio. As metas serão fixadas após medir em laboratório.

A gMSA exige a chave raiz KDS no domínio e o direito *Fazer logon como um serviço* nos DCs. Os dois pontos devem ser conferidos antes da instalação.

### Perfis de coleta

Cada agente usa um perfil, conforme a função do servidor:

| Perfil | Para | Coleta |
|---|---|---|
| `basico` | Qualquer Windows Server | Falhas de logon, bloqueios, contas e grupos locais, log apagado, serviço instalado, desligamentos e saúde |
| `impressao` | Servidores de impressão | O básico sem os logons certos, mais documentos não impressos, impressoras com defeito, drivers recusados e o spooler |
| `arquivos` | Servidores de arquivos | O básico sem os logons certos, mais erros de disco e do NTFS, perda de versões anteriores e o serviço de compartilhamento |
| `controlador-de-dominio` | DCs | Tudo do básico, mais Kerberos, NTLM, contas e grupos do domínio, objetos do AD e replicação |

- O perfil é definido no próprio servidor. O sistema central não consegue ampliar o que o agente coleta.
- O administrador do servidor pode acrescentar ou retirar eventos no arquivo do agente.
- A página do servidor mostra primeiro o que importa para o perfil: as falhas por impressora ou o espaço e os erros de disco.
- Novos perfis podem ser contribuídos sem mudar o restante do sistema.
- Fora de um domínio não existe gMSA. Nesse caso, o serviço usa uma conta virtual (`NT SERVICE\...`), também limitada à leitura de logs.

### Funcionamento

1. Assina os canais do Windows, filtrando pelos eventos da lista.
2. Procura eventos novos a cada meio segundo e os envia em lotes comprimidos.
3. Só avança o marcador de leitura depois que o servidor confirma a gravação.
4. Se o envio falhar, tenta de novo com intervalos crescentes. Os eventos continuam no log do Windows.
5. Manda um sinal de vida por minuto, com versão, atraso da leitura e dados de saúde.
6. Manda um pulso por segundo, só com processador e memória, para a tela ao vivo.

**Limite conhecido:** se a comunicação ficar parada por mais tempo do que o log do Windows consegue guardar, eventos se perdem. O agente detecta o buraco e envia um aviso de **lacuna**, que aparece na tela. O tamanho do log de Segurança deve ser ajustado com base no volume medido.

### Cadastro

O administrador cadastra o servidor em **Configurações** e recebe um token, mostrado uma única vez. Cada DC tem o seu, que pode ser trocado, ou o servidor desativado, sem afetar os outros. O banco guarda só o hash. No DC, o arquivo com o token só pode ser lido pela conta do agente e por administradores.

## 4. Eventos coletados

Um evento é identificado por **canal + provedor + ID**, pois o mesmo ID pode existir em provedores diferentes.

### Bloqueios e falhas de autenticação (canal Security)

| ID | Significado | Subcategoria de auditoria |
|---|---|---|
| 4740 | Conta bloqueada | User Account Management |
| 4767 | Conta desbloqueada | User Account Management |
| 4771 | Falha de pré-autenticação Kerberos | Kerberos Authentication Service |
| 4768 | Pedido de TGT: login Kerberos, certo ou não | Kerberos Authentication Service |
| 4776 | Validação NTLM, certa ou não | Credential Validation |
| 4625 | Falha de logon **no próprio DC** | Logon / Account Lockout |
| 4624 | Logon certo **no próprio DC**: só LDAP, RADIUS (Wi-Fi e VPN) e tela do servidor | Logon |

Quando alguém erra a senha em uma estação, o DC normalmente registra 4771 ou 4776. O 4625 fica no log da estação, que não é coletado.

### Contas, grupos e políticas (canal Security)

| ID | Significado | Subcategoria de auditoria |
|---|---|---|
| 4720, 4726 | Conta criada, excluída | User Account Management |
| 4722, 4725 | Conta habilitada, desabilitada | User Account Management |
| 4723, 4724 | Troca e redefinição de senha | User Account Management |
| 4738, 4781 | Conta alterada, renomeada | User Account Management |
| 4741, 4742, 4743 | Computador criado, alterado, excluído | Computer Account Management |
| 4727, 4731, 4754 | Grupo criado (global, local, universal) | Security Group Management |
| 4728, 4732, 4756 | Membro adicionado | Security Group Management |
| 4729, 4733, 4757 | Membro removido | Security Group Management |
| 4730, 4734, 4758 | Grupo excluído | Security Group Management |
| 4719 | Política de auditoria alterada | Audit Policy Change |
| 4739 | Política do domínio alterada | Authentication Policy Change |
| 5136, 5137, 5141 | Objeto do AD alterado, criado, excluído (inclui GPO) | Directory Service Changes, mais SACL nos objetos |

### Sistema

| Canal | ID | Significado |
|---|---|---|
| Security | 1102 | Log de Segurança apagado |
| System | 104 | Outro log apagado |
| System | 7045 | Serviço instalado |
| System | 41, 6008 | Desligamento inesperado |
| System | 1074 | Desligamento ou reinício solicitado |

### Servidores de impressão

Canal `Microsoft-Windows-PrintService/Admin`, já ligado no Windows. O provedor é `Microsoft-Windows-PrintService`.

| ID | Significado |
|---|---|
| 372, 314 | Documento não impresso, ou parado no meio |
| 315, 319, 320, 361, 367 | Impressora não compartilhada, sem driver, sem porta ou que não iniciou |
| 99, 363 | O spooler falhou |
| 215, 808 | Driver não instalado, módulo recusado pelo spooler |

O agente apaga o **nome do documento** antes de enviar, mesmo em eventos de impressão incluídos à mão. O nome de quem imprimiu e o do computador são enviados nas falhas.

### Servidores de arquivos

Canal `System`. Não exige ligar nenhuma auditoria.

| Provedor | ID | Significado |
|---|---|---|
| disk | 7, 11, 52, 153 | Setor defeituoso, erro no controlador, disco prestes a falhar, operação repetida |
| Ntfs, Microsoft-Windows-Ntfs | 55, 131, 140 | Sistema de arquivos corrompido, falha de gravação (o 140 só no segundo provedor) |
| volsnap | 25, 36 | Versões anteriores apagadas por falta de espaço |

Quem abre, muda ou apaga arquivos não é coletado.

Os dois perfis também coletam o 7031 e o 7034 do `Service Control Manager`: um serviço parou de repente.

### Logins que deram certo

Servem para saber se a pessoa entrou depois de um erro. Como são muitos, o agente escolhe antes de enviar, e o resto nem sai do servidor:

- Só contas de pessoas e de sistemas. Contas de computador e gMSA (terminadas em `$`) ficam de fora.
- O acesso automático pela rede, como abrir uma pasta, não é enviado. No 4624, ele é a maior parte.
- A mesma conta, do mesmo lugar e pelo mesmo caminho, é enviada no máximo uma vez a cada 5 minutos. Por isso, **a quantidade de logins certos não é um total**. Uma falha da conta zera essa espera: o login certo logo depois sempre é enviado.

Esses eventos mostram quando e de onde cada pessoa entra. São dados pessoais: só quem vê as falhas de login os vê, e eles somem no prazo de retenção. Para não coletá-los, veja `docs/configuracao.md`.

### Auditoria recomendada nos DCs

| Subcategoria | Configuração |
|---|---|
| Credential Validation | Êxito e falha |
| Kerberos Authentication Service | Êxito e falha |
| Logon | Êxito e falha |
| Account Lockout | Êxito e falha |
| User Account Management | Êxito e falha |
| Computer Account Management | Êxito e falha |
| Security Group Management | Êxito e falha |
| Audit Policy Change | Êxito e falha |
| Authentication Policy Change | Êxito |
| Directory Service Changes | Êxito |

Aplicar por GPO na OU dos controladores de domínio, para que todos fiquem iguais. O script `infra/windows/configurar-auditoria.ps1` cria essa GPO, que também mantém as demais auditorias comuns em um DC.

O log de Segurança deve estar no modo **Circular**. No modo **Retain**, o Windows para de gravar eventos novos quando o log enche. O agente verifica o modo e a ocupação do log e avisa nesse caso, pois a ausência de eventos pareceria tranquilidade.

Se uma GPO define `Retention` direto no registro, em `HKLM\SOFTWARE\Policies\Microsoft\Windows\EventLog\<log>`, o valor precisa ser **texto** (`REG_SZ` com `0`). Gravado como `DWORD`, o log pode ficar em Retain mesmo com o valor 0, e o `wevtutil sl` não desfaz isso. Para conferir o que está em vigor: `wevtutil gl Security`.

### Cuidados na interpretação

- No 4740, a máquina de origem vem no campo `TargetDomainName`, apesar do nome. Ela pode vir vazia; nesse caso, a tela diz que ela não foi informada. O log filtrado pela conta mostra as falhas anteriores e a origem delas.
- Grupos privilegiados são reconhecidos pelo **SID**, nunca pelo nome, que muda conforme o idioma. Exemplos: Admins. do Domínio (RID 512), Administradores de Esquema (518), Administradores de Empresa (519) e Administradores (`S-1-5-32-544`).
- Horários são gravados em UTC e exibidos no fuso configurado.

## 5. Recebimento

| Rota | Uso |
|---|---|
| `POST /api/v1/agente/eventos` | Lote de eventos |
| `POST /api/v1/agente/sinal` | Sinal de vida, saúde e lacunas |
| `POST /api/v1/agente/pulso` | Processador e memória a cada segundo |

- Autenticação pelo token do servidor. O DC é identificado pelo token, não pelo que o agente declara.
- Formato validado, com limite de tamanho antes e depois de descomprimir, e limite de frequência.
- Reenviar um lote não duplica dados.
- Textos dos eventos são tratados como não confiáveis: um nome de usuário ou máquina pode conter código malicioso. A tela sempre os escapa, e a exportação neutraliza fórmulas de planilha.
- A interface terá um link para o código-fonte da versão em uso, como pede a AGPL-3.0.
- Textos da interface ficam em arquivos próprios, separados do código, para permitir tradução.
- O protocolo é versionado e será documentado, para permitir outros coletores.

## 6. Modelo do banco

| Tabela | Conteúdo principal |
|---|---|
| `servidores` | nome, hash do token, ativo, versão do agente, último sinal |
| `eventos` | servidor, canal, provedor, ID do evento, número do registro, horário, conta alvo (nome e SID), autor (nome e SID), máquina, IP, código do resultado, dados extras (`jsonb`) |
| `ocorrencias` | tipo, gravidade, resumo, situação, quem tratou, observação |
| `medicoes` | servidor, horário, disco, memória, CPU, serviços |
| `lacunas` | servidor, canal, período sem dados |
| `usuarios`, `sessoes` | login, hash da senha, papel, ativo, validade |
| `registros_acesso` | quem, quando, ação, filtros usados, IP |
| `configuracoes` | retenção, fuso, limites, grupos vigiados |

- **Partições:** `eventos` é particionada por dia. Apagar dados vencidos é remover a partição, sem limpeza pesada. As partições serão criadas em SQL próprio nas migrações. O JIT do Postgres fica desligado nas conexões do Observador: com tantas partições, compilar uma consulta leva segundos, e executá-la, milissegundos.
- **Sem duplicação:** chave única em servidor + canal + número do registro + horário.
- **Ocorrências** guardam uma cópia do essencial, pois podem durar mais que o evento original. Os bloqueios seguem a retenção dos eventos.

### Regra dos bloqueios

O mesmo bloqueio pode aparecer em mais de um DC. A consulta junta os eventos 4740 do **mesmo SID**, em janela de 2 minutos e sem desbloqueio entre eles. Não há tabela de bloqueios: como tudo é montado na hora, um evento atrasado entra no lugar certo. Todos os eventos originais são mantidos, e a tela mostra em quais DCs o bloqueio foi registrado.

No NTLM, o Windows grava a mesma falha duas vezes no mesmo DC: 4776 e 4625. As telas contam uma só e mantêm o 4625, que traz mais detalhes. No LDAP, o nome de computador do evento é tratado como o do próprio DC, e a origem mostrada é o endereço. No RADIUS, o 4625 não traz a origem.

Entre DCs também há repetição: quem recusa a senha confere com o DC principal (PDC), e os dois gravam a tentativa. No principal, o 4771 traz como origem o endereço do outro DC. As telas mostram só o original, com o computador verdadeiro. A cópia é reconhecida quando a origem é o endereço de outro servidor observado e ele tem uma falha da mesma conta em até 1 segundo. O endereço de cada servidor vem da conexão do próprio agente, sem nada para configurar. Se o original não chegou, o evento continua aparecendo.

## 7. Telas

| Tela | Conteúdo |
|---|---|
| **Painel** | Processador e memória de cada servidor, log ao vivo, contas bloqueadas e falhas de login por conta |
| **Logs** | Busca no histórico, com filtros salvos e exportação |
| **Servidores** | Todos os servidores. Ao clicar em um: processador, memória, discos, serviços, problemas e o log só dele |
| **Administração** | Registros de acesso, usuários e configurações |
| **Ajuda** | Explicação das telas, dos motivos de falha e dos papéis, só do que a pessoa pode ver |

As mudanças em contas, grupos e políticas (quem fez, o quê e em quem) aparecem no log como **Alterações**. Uma tela própria de auditoria, com ocorrências, ainda não existe. O passo a passo das telas está em [uso.md](uso.md).

Cada evento tem uma explicação em português e, para quem precisar, os dados originais. Um painel sem dados deve dizer se **nada aconteceu** ou se **o agente está sem sinal**.

O **log ao vivo** reúne falhas de login, logins certos, bloqueios, alterações e eventos do sistema em uma lista só, com filtro por servidor, tipo e texto (conta, computador ou IP). Não há telas separadas para bloqueios e falhas. Cada linha se abre com os detalhes e os dados originais. Alterações só aparecem para quem tem acesso à auditoria.

Uma falha ou um bloqueio abre a **janela de análise** da conta: o que parece ser, o que conferir, os erros agrupados por motivo e origem, outras contas que falharam a partir do mesmo endereço e a linha do tempo. A leitura vem de regras simples em `servidor/src/lib/leitura.ts`: tentativas no mesmo instante ou em intervalos que se repetem indicam um programa, e não uma pessoa. Um login certo do mesmo lugar depois da última falha indica que o problema se resolveu. O texto diz o que *parece* ser e nunca afirma mais do que os eventos mostram.

A tela **Logs** procura em todo o histórico guardado: período ou datas exatas, tipo, servidor, conta, origem, motivo da falha, caminho do login e número do evento. O filtro fica no endereço da página, e cada pessoa pode salvar os seus. A exportação gera um CSV que o Excel abre direto, com até 50 mil eventos por vez, dos mais recentes; se houver mais, a última linha avisa. Só exporta quem tem a permissão, e cada exportação fica nos registros de acesso com o filtro usado.

O Painel e a tela de Servidores perguntam por novidades a cada segundo, enquanto a aba estiver à vista. Um evento costuma aparecer de 1 a 2 segundos depois de gravado pelo Windows. Discos, serviços e o menu se atualizam a cada minuto. Os últimos valores de processador e memória ficam na memória do app, que por isso roda em um só processo.

**Visual:** sóbrio e compacto, com tabelas em vez de cartões. Uma cor de destaque para ações e gráficos; verde, amarelo e vermelho só indicam situação e vêm sempre com texto. As cores dos temas claro e escuro ficam em `servidor/src/app/globals.css`, e o tema é guardado em um cookie do navegador.

As fontes do visual vêm no próprio sistema. São baixadas na montagem e servidas pelo Observador: o navegador não acessa nenhum site externo.

## 8. Acesso

| Permissão | Administrador | Auditor | Técnico | Consulta |
|---|:-:|:-:|:-:|:-:|
| Painel com totais, sem nomes | ✓ | ✓ | ✓ | ✓ |
| Bloqueios e falhas de senha | ✓ | ✓ | ✓ | |
| Saúde dos servidores | ✓ | ✓ | ✓ | |
| Auditoria e busca completa | ✓ | ✓ | | |
| Exportar | ✓ | ✓ | | |
| Ver registros de acesso | ✓ | ✓ | | |
| Tratar ocorrências | ✓ | ✓ | | |
| Usuários, servidores e configurações | ✓ | | | |

- A permissão é verificada no servidor em toda consulta, não apenas escondida na tela.
- Login próprio, para funcionar mesmo com o AD fora do ar. O login pelo AD é adicional e opcional.
- **Login pelo AD:** um administrador importa cada pessoa e escolhe o papel. Os grupos do AD não dão acesso, para que quem administra o AD não possa se autorizar sozinho. A senha é conferida em um DC por LDAPS e nunca é guardada. A busca da importação usa a senha de quem importa: não há conta de serviço.
- A conta do AD é reconhecida pelo SID. Uma conta nova com o mesmo login não herda o acesso.
- **Senhas:** guardadas com scrypt, com mínimo de 12 caracteres. O administrador nunca escolhe a senha de alguém: o sistema gera uma temporária, trocada no primeiro acesso.
- **Tentativas:** 5 por login e endereço a cada 15 minutos, e 30 por login somando todos os endereços. No AD, 3 e 4, para não bloquear a conta no domínio.
- **Sessão:** 12 horas, configurável, e no máximo 8 para quem é do AD. Desativar a conta no AD só impede a próxima entrada: para cortar na hora, desative também no Observador. Trocar ou redefinir a senha e desativar ou remover o usuário encerram as sessões abertas.
- **Remover usuário:** a pessoa some das telas, a senha e os filtros salvos são apagados e o login pode ser usado de novo. O nome e o login continuam no banco só para os registros de acesso mostrarem quem fez o quê.
- Sempre resta ao menos um administrador ativo.
- Entradas, entradas recusadas, exportações e mudanças em usuários, servidores e configurações são registradas. O token nunca aparece nos registros. Abrir uma tela não é. O sistema não oferece forma de editar ou apagar esses registros.

## 9. Privacidade

Os eventos contêm dados pessoais: nomes de conta, máquinas, IPs e horários.

- **Retenção padrão:** 90 dias para eventos e medições, configurável na tela. Os registros de acesso não são apagados.
- **Mínimo necessário:** o agente só envia campos úteis às telas.
- **Backups** contêm os mesmos dados: exigem acesso restrito e prazo de guarda compatível.
- Cada organização deve definir finalidade, informar seus usuários e validar o uso com o encarregado de dados.

## 10. Instalação e operação

- Imagens montadas em uma máquina com internet e levadas ao servidor em arquivo, com `docker save` e `docker load`.
- HTTPS obrigatório, com certificado interno (abaixo).
- O firewall deve limitar a porta do Observador aos DCs e à rede da equipe.
- Backup diário do banco, com cópia fora do servidor e restauração testada.
- Limites de memória e de logs nos contêineres, para não prejudicar outros sistemas da máquina.

### Certificado interno

1. A organização gera uma **autoridade certificadora (CA) própria** e, com ela, o certificado do servidor. Quem já tem uma CA interna pode usá-la.
2. O certificado do servidor vale 1 ano e é emitido para o nome DNS interno do Observador.
3. O agente recebe o certificado público da CA na instalação e confia somente nela para falar com o servidor.
4. Os computadores da equipe recebem o certificado público da CA por GPO, para o navegador não mostrar aviso.
5. A **chave privada da CA** fica guardada fora do servidor e do repositório. Quem a tiver pode se passar por sites internos nesses computadores. Por isso, a CA será restrita ao domínio interno (*name constraints*).
6. A tela avisa com 30 dias de antecedência quando o certificado for vencer, pois o vencimento interrompe o envio dos agentes.

Os scripts estão em `infra/`, e o passo a passo, em [instalacao.md](instalacao.md). O aviso de vencimento na tela ainda não existe: por enquanto, use `certificado.sh situacao`.

## 11. Repositório

```
Observador/
├── agente/      serviço do Windows, em Go
├── servidor/    app, worker e migrações
├── infra/       compose, proxy, instalação e backup
├── docs/        documentação
├── .github/     modelos de issue e de pull request
├── CODE_OF_CONDUCT.md
├── CONTRIBUTING.md
├── LICENSE
├── SECURITY.md
└── README.md
```

Testes usam eventos fictícios. **Nunca** publicar logs, nomes, IPs ou domínios reais no repositório, nem em issues.

## 12. Documentação

| Documento | Conteúdo | Quando |
|---|---|---|
| `README.md` | O que é, situação e como começar | Pronto, atualizado a cada etapa |
| `CONTRIBUTING.md` | Como contribuir | Pronto |
| `SECURITY.md` | Como relatar falhas | Pronto |
| `docs/arquitetura.md` | Desenho e decisões | Pronto |
| `docs/configuracao.md` | Todas as opções | Pronto |
| `docs/protocolo.md` | Comunicação entre agente e servidor | Pronto |
| `docs/instalacao.md` | Servidor, certificado, agente, auditoria do Windows, backup, atualização e renovação do certificado | Pronto |
| `docs/uso.md` | Guia das telas, dos papéis e das tarefas comuns | Pronto |
| Ajuda, no próprio sistema | Resumo do uso, conforme o papel. Fica em `servidor/src/app/(sistema)/ajuda/` | Pronto |
| `CHANGELOG.md` | Mudanças de cada versão | Primeira versão publicada |

## 13. Etapas

| Etapa | Entrega | Pronta quando |
|---|---|---|
| **1. Preparação** | Levantamento da auditoria, do tamanho dos logs e do volume nos DCs | Sabemos quais eventos existem e quantos dias o log guarda |
| **2. Coleta** | Agente, recebimento e banco | Em laboratório, desligar o servidor e religar não perde nem duplica eventos |
| **3. Acesso** | Login, papéis, registros de acesso e busca | Testes comprovam que cada papel só acessa o permitido |
| **4. Bloqueios** | Log ao vivo, com filtro por conta | Um bloqueio de teste aparece uma vez, com a origem disponível |
| **5. Auditoria** | Contas, grupos, políticas e ocorrências | Incluir alguém em um grupo privilegiado gera ocorrência, em qualquer idioma |
| **6. Saúde** | Medições, serviços, agente sem sinal e replicação | Parar um agente ou a replicação gera aviso |

Uma etapa só termina com os documentos dela prontos.

O agente vai primeiro para o laboratório, depois para um DC por alguns dias e só então para os demais.

### Comandos da etapa 1

Só fazem leitura. Executar em cada DC, em um PowerShell como administrador:

```powershell
# Política de auditoria em vigor
auditpol /get /category:*

# Tamanho, modo e quantidade de registros do log de Segurança
Get-WinEvent -ListLog Security | Format-List LogMode, MaximumSizeInBytes, FileSize, RecordCount

# Evento mais antigo e mais recente: mostram quantos dias o log guarda e se ele ainda grava
Get-WinEvent -LogName Security -Oldest -MaxEvents 1 | Format-List TimeCreated, Id
Get-WinEvent -LogName Security -MaxEvents 1 | Format-List TimeCreated, Id

# Quantidade de cada evento principal nas últimas 24 horas
$ids = 4740, 4767, 4771, 4776, 4625, 4720, 4726, 4728, 4732, 4756
$contagem = foreach ($id in $ids) {
    $filtro = @{ LogName = 'Security'; Id = $id; StartTime = (Get-Date).AddDays(-1) }
    $total = @(Get-WinEvent -FilterHashtable $filtro -ErrorAction SilentlyContinue).Count
    [pscustomobject]@{ Evento = $id; Total = $total }
}
$contagem | Format-Table -AutoSize
```

Total zero não prova que a auditoria está desligada: pode não ter havido o evento. Comparar com o resultado do `auditpol`.

## 14. Em aberto

| Questão | Proposta | Decidir até |
|---|---|---|
| Nome DNS interno do Observador, usado no certificado | A definir pela organização | Etapa 2 |
| Assinatura digital do `.exe` | Certificado interno no início | Antes de instalar em DC |
| Permissões da gMSA para serviços e replicação | Testar em laboratório; se exigir privilégio alto, usar os logs *Directory Service* e *DFS Replication* | Etapa 6 |
