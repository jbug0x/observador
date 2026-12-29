# Segurança

## Relatar uma falha

**Não abra uma issue pública.** No GitHub, use a aba **Security** do repositório e a opção **Report a vulnerability**. O relato fica visível só para os mantenedores.

Informe a versão, a parte afetada (agente, servidor ou instalação), os passos para reproduzir e o impacto. Não envie logs nem dados reais.

Pedimos um prazo para corrigir antes da divulgação. O projeto é mantido por voluntários, então não há garantia de tempo de resposta. Quem relatar será creditado, se quiser.

## Versões com suporte

Ainda não há versão publicada. Depois disso, as correções sairão para a versão mais recente.

## O que mais nos preocupa

- O agente fazer algo além de ler e enviar eventos.
- Um servidor ou uma pessoa se passar por um agente, ou pelo Observador.
- Acesso a eventos sem a permissão necessária.
- Texto malicioso dentro de um evento ser executado na tela ou na exportação.
- Vazamento de tokens, senhas ou chaves.

## Cuidados de quem instala

- Mantenha o Observador na rede interna, sem expor à internet.
- Limite no firewall quem acessa a porta do sistema.
- Guarde a chave privada da autoridade certificadora fora do servidor.
- Proteja os backups como protege os próprios logs.
- Confira o hash do agente antes de instalar.
- Teste em um servidor não crítico antes de instalar em um controlador de domínio.
