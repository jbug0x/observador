# Observador

Sistema livre para acompanhar servidores Windows de forma simples, em português, com foco em Active Directory.

Ele reúne os eventos importantes de vários servidores e ajuda a responder:

- Quem foi bloqueado, e a partir de qual máquina?
- Onde estão ocorrendo falhas de senha?
- Quem alterou contas e grupos, principalmente os privilegiados?
- Algum log foi apagado ou algum serviço novo foi instalado?
- Os servidores estão saudáveis e enviando dados?

**O Observador só observa.** Ele não desbloqueia contas, não altera configurações e não executa comandos nos servidores.

> **Situação:** em uso com controladores de domínio Windows Server 2025, ainda antes da versão 1.0. Comece por um laboratório ou por um só servidor.

## O que já faz

- **Painel ao vivo:** eventos na tela 1 ou 2 segundos depois de o Windows gravá-los, com processador e memória de cada servidor.
- **Análise de conta:** diz se as falhas parecem ser de uma pessoa ou de um programa com senha antiga, de onde vêm e o que conferir.
- **Logs:** busca em todo o histórico, com filtros salvos e exportação para planilha.
- **Saúde:** discos, serviços, agente sem sinal e perda de eventos.
- **Acesso:** quatro papéis, login próprio ou pelo AD e registro de quem fez o quê.
- **Avisos por e-mail** de contas bloqueadas, servidores sem sinal e logs apagados.
- **Configurações e ajuda** dentro do próprio sistema.

## Como funciona

Um agente leve, instalado em cada servidor Windows, lê os eventos selecionados e os envia por HTTPS. O sistema central roda em Docker, guarda os dados e mostra as telas.

```
Servidores Windows (agente) ──HTTPS──> Observador (Docker) <── navegador
```

- **Agente:** Go
- **Sistema web e worker:** Next.js, TypeScript e Drizzle
- **Banco:** Postgres 17
- **HTTPS:** Caddy

O sistema funciona em redes sem internet e não envia dados a terceiros.

## Como começar

- **Instalar:** siga o [guia de instalação](docs/instalacao.md). É preciso um Linux com Docker e um certificado interno; o guia mostra como criar um.
- **Experimentar sem um servidor Windows:** o [ambiente de desenvolvimento](CONTRIBUTING.md#ambiente-de-desenvolvimento) traz eventos fictícios.

## Para quem é

Para equipes de TI que querem uma visão clara dos seus servidores sem manter uma plataforma grande. Se você precisa correlacionar eventos de muitos tipos de sistema, conheça o Wazuh e o Graylog.

## Documentação

- [Uso](docs/uso.md): telas, papéis e tarefas comuns
- [Instalação](docs/instalacao.md): servidor, certificado, agente, backup e atualização
- [Configuração](docs/configuracao.md): todas as opções
- [Arquitetura](docs/arquitetura.md): desenho, decisões e eventos coletados
- [Protocolo do agente](docs/protocolo.md): comunicação entre agente e servidor
- [Como contribuir](CONTRIBUTING.md)
- [Segurança](SECURITY.md): como relatar falhas
- [Código de conduta](CODE_OF_CONDUCT.md)

## Privacidade

Logs contêm dados pessoais, como nomes de conta, máquinas, IPs e horários. Quem instala o Observador é responsável por definir a finalidade, limitar o acesso, ajustar o prazo de retenção e cumprir as leis aplicáveis, como a LGPD.

## Licença

Software livre sob a [GNU Affero General Public License, versão 3](LICENSE) (`AGPL-3.0-only`). Você pode usar, estudar, modificar e redistribuir. Quem distribuir uma versão modificada, ou oferecê-la a usuários pela rede, precisa disponibilizar o código dela sob a mesma licença.
