# Observador

Sistema livre para acompanhar servidores Windows de forma simples, em português, com foco em Active Directory.

Ele reúne os eventos importantes de vários servidores e ajuda a responder:

- Quem foi bloqueado, e a partir de qual máquina?
- Onde estão ocorrendo falhas de senha?
- Quem alterou contas e grupos, principalmente os privilegiados?
- Algum log foi apagado ou algum serviço novo foi instalado?
- Os servidores estão saudáveis e enviando dados?

**O Observador só observa.** Ele não desbloqueia contas, não altera configurações e não executa comandos nos servidores.

> **Situação:** em desenvolvimento inicial. O agente já lê os logs e o servidor os guarda, e já existem login com papéis e as telas ao vivo do painel e dos servidores. Já dá para instalar em laboratório, seguindo o [guia de instalação](docs/instalacao.md). Faltam as ocorrências de auditoria e a exportação.

## Como vai funcionar

Um agente leve, instalado em cada servidor Windows, lê os eventos selecionados e os envia por HTTPS. O sistema central roda em Docker, guarda os dados e mostra as telas.

```
Servidores Windows (agente) ──HTTPS──> Observador (Docker) <── navegador
```

- **Agente:** Go
- **Sistema web e worker:** Next.js, TypeScript e Drizzle
- **Banco:** Postgres 17
- **HTTPS:** Caddy

O sistema funciona em redes sem internet e não envia dados a terceiros.

## Para quem é

Para equipes de TI que querem uma visão clara dos seus servidores sem manter uma plataforma grande. Se você precisa correlacionar eventos de muitos tipos de sistema, conheça o Wazuh e o Graylog.

## Documentação

- [Arquitetura](docs/arquitetura.md): desenho, decisões e etapas
- [Instalação](docs/instalacao.md): servidor, certificado, agente e backup
- [Configuração](docs/configuracao.md): opções
- [Protocolo do agente](docs/protocolo.md): comunicação entre agente e servidor
- [Como contribuir](CONTRIBUTING.md)
- [Segurança](SECURITY.md): como relatar falhas
- [Código de conduta](CODE_OF_CONDUCT.md)

O guia de instalação será publicado com a primeira versão instalável.

## Privacidade

Logs contêm dados pessoais, como nomes de conta, máquinas, IPs e horários. Quem instala o Observador é responsável por definir a finalidade, limitar o acesso, ajustar o prazo de retenção e cumprir as leis aplicáveis, como a LGPD.

## Licença

Software livre sob a [GNU Affero General Public License, versão 3](LICENSE) (`AGPL-3.0-only`). Você pode usar, estudar, modificar e redistribuir. Quem distribuir uma versão modificada, ou oferecê-la a usuários pela rede, precisa disponibilizar o código dela sob a mesma licença.
