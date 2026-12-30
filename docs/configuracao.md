# Configuração

**Situação:** o `.env` e a parte do agente já valem. A tela de administração ainda é uma proposta, exceto os usuários.

Tudo o que muda de uma organização para outra fica em um destes três lugares:

| Onde | O que guarda | Quem altera |
|---|---|---|
| Arquivo `.env` | Instalação: porta, endereço, senhas | Quem administra o Docker |
| Arquivo do agente | O que coletar em cada servidor Windows | Quem administra aquele servidor |
| Tela de administração | Uso do dia a dia: retenção, grupos vigiados, usuários | Administrador do Observador |

## Instalação (`.env`)

| Opção | Exemplo | Descrição |
|---|---|---|
| `VERSAO` | `1.0.0` | Versão das imagens |
| `ENDERECO` | `observador.exemplo.local` | Nome no DNS interno, igual ao do certificado |
| `PORTA_HTTPS` | `443` | Porta publicada |
| `POSTGRES_DB`, `POSTGRES_USER` | `observador` | Banco e usuário |
| `POSTGRES_PASSWORD` | gerada na instalação | Senha do banco |
| `FUSO` | `America/Sao_Paulo` | Fuso dos horários na tela |

O `.env` nunca vai para o repositório. O `instalar.sh` o cria a partir do `.env.example`. A senha do banco só vale na primeira instalação: mudar aqui depois não a muda no banco.

## Agente (`agente.yaml`)

```yaml
servidor: https://observador.exemplo.local
arquivo_token: C:\ProgramData\Observador\token
arquivo_ca: C:\ProgramData\Observador\ca.crt

# basico ou controlador-de-dominio
perfil: controlador-de-dominio

# Ajustes sobre o perfil (opcional)
incluir:
  - canal: System
    provedor: Microsoft-Windows-Kernel-General
    id: 12
    so_falhas: false   # true: só eventos de falha de auditoria
ignorar:
  - canal: Security
    provedor: Microsoft-Windows-Security-Auditing
    id: 4742

# Serviços acompanhados além dos do perfil (opcional)
servicos: [Spooler]
```

- O padrão é `C:\ProgramData\Observador\agente.yaml`. Outro caminho pode ser indicado com `-config`.
- Uma opção escrita errada impede o agente de iniciar, em vez de ser ignorada.
- `servidor` precisa usar `https`. Só `localhost` aceita `http`, para desenvolvimento.
- `arquivo_ca` aceita PEM ou DER, o formato que o Windows costuma exportar.
- Na mesma pasta ficam `estado.json`, com o ponto de retomada de cada canal, e `agente.log`. Apagar o `estado.json` faz o agente reler o log desde o início, sem duplicar eventos.

Para conferir a configuração e o acesso aos logs, sem enviar nada:

```powershell
.\observador-agente.exe -verificar
```

Para não coletar os logins que deram certo:

```yaml
incluir:
  - { canal: Security, provedor: Microsoft-Windows-Security-Auditing, id: 4768, so_falhas: true }
  - { canal: Security, provedor: Microsoft-Windows-Security-Auditing, id: 4776, so_falhas: true }
ignorar:
  - { canal: Security, provedor: Microsoft-Windows-Security-Auditing, id: 4624 }
```

O sistema central não altera esse arquivo nem amplia a coleta.

## Tela de administração

| Opção | Padrão |
|---|---|
| Nome da organização e logotipo | vazio |
| Retenção de eventos | 90 dias |
| Tempo até considerar um agente sem sinal | 5 minutos |
| Janela para juntar o mesmo bloqueio | 2 minutos |
| Limite de falhas de senha para gerar ocorrência | a definir após medir o volume |
| Grupos vigiados | grupos privilegiados conhecidos, pelo SID |
| Serviços acompanhados | conforme o perfil do servidor |

Mudanças feitas na tela ficam nos registros de acesso.
