# Configuração

**Situação:** proposta. Os nomes serão confirmados quando o código existir.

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
| `SEGREDO_APP` | gerado na instalação | Protege as sessões |

O `.env` nunca vai para o repositório. Haverá um `.env.example` sem valores secretos.

## Agente (`agente.yaml`)

```yaml
servidor: https://observador.exemplo.local
arquivo_token: C:\ProgramData\Observador\token
arquivo_ca: C:\ProgramData\Observador\ca.crt

# basico ou controlador-de-dominio
perfil: controlador-de-dominio

# Ajustes sobre o perfil (opcional)
incluir: []
ignorar:
  - canal: Security
    provedor: Microsoft-Windows-Security-Auditing
    id: 4742
```

O sistema central não altera esse arquivo nem amplia a coleta.

## Tela de administração

| Opção | Padrão |
|---|---|
| Nome da organização e logotipo | vazio |
| Fuso horário | `America/Sao_Paulo` |
| Retenção de eventos | 90 dias |
| Tempo até considerar um agente sem sinal | 5 minutos |
| Janela para juntar o mesmo bloqueio | 2 minutos |
| Limite de falhas de senha para gerar ocorrência | a definir após medir o volume |
| Grupos vigiados | grupos privilegiados conhecidos, pelo SID |
| Serviços acompanhados | conforme o perfil do servidor |

Mudanças feitas na tela ficam nos registros de acesso.
