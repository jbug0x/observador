# Configuração

Tudo o que muda de uma organização para outra fica em um destes três lugares:

| Onde | O que guarda | Quem altera |
|---|---|---|
| Arquivo `.env` | Instalação: porta, endereço, senhas | Quem administra o Docker |
| Arquivo do agente | O que coletar em cada servidor Windows | Quem administra aquele servidor |
| Tela **Configurações** | Uso do dia a dia: servidores, prazos e avisos | Administrador do Observador |

## Instalação (`.env`)

| Opção | Exemplo | Descrição |
|---|---|---|
| `VERSAO` | `1.0.0` | Versão das imagens |
| `ENDERECO` | `observador.exemplo.local` | Nome no DNS interno, igual ao do certificado |
| `PORTA_HTTPS` | `443` | Porta publicada |
| `POSTGRES_DB`, `POSTGRES_USER` | `observador` | Banco e usuário |
| `POSTGRES_PASSWORD` | gerada na instalação | Senha do banco |
| `FUSO` | `America/Sao_Paulo` | Fuso dos horários na tela |
| `AD_DOMINIO` | `exemplo.local` | Nome DNS do domínio. Vazio desliga o login pelo AD |
| `AD_SERVIDORES` | `dc01.exemplo.local,dc02.exemplo.local` | Controladores consultados, na ordem. Use o nome que está no certificado de cada um |
| `AD_CA` | `./certificados/ca.crt` | CA que emitiu o certificado dos controladores, em PEM. Só mude se for outra |

O `.env` nunca vai para o repositório. O `instalar.sh` o cria a partir do `.env.example`. A senha do banco só vale na primeira instalação: mudar aqui depois não a muda no banco.

### Login pelo AD

É opcional e convive com os usuários locais. Mantenha ao menos um administrador local, para entrar quando o AD estiver fora do ar.

1. Os controladores precisam aceitar **LDAPS** (porta 636) com certificado de uma CA interna. Com o AD CS corporativo, isso costuma já funcionar. O servidor do Observador precisa alcançar essa porta e resolver os nomes no DNS interno.
2. Preencha `AD_DOMINIO` e `AD_SERVIDORES` no `.env` e rode `docker compose up -d`.
3. Em **Usuários**, use **Importar do AD**: informe o seu login e a sua senha do Windows, procure a pessoa e escolha o papel.

Só entra quem foi importado. Os grupos do AD não dão acesso nem mudam o papel. Se aparecer "Não foi possível falar com o AD", o motivo está em `docker compose logs app`.

O limite é de 3 tentativas por endereço e 4 por login a cada 15 minutos. Se o domínio bloqueia contas com 4 erros ou menos, senhas erradas no Observador podem bloquear a conta.

Se o login de alguém mudar no AD, remova o usuário e importe de novo.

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

## Tela Configurações

Só administradores a abrem. As mudanças valem na hora, sem reiniciar nada, e ficam nos registros de acesso.

| Opção | Padrão | Limites | Descrição |
|---|---|---|---|
| Nome da organização | vazio | até 60 caracteres | Aparece no menu e na tela de entrada, que é vista antes do login |
| Duração da sessão | 12 horas | 1 a 24 | Vale na próxima entrada. Quem é do AD fica no máximo 8 |
| Avisar agente sem sinal após | 5 minutos | 2 a 1440 | O agente manda um sinal por minuto |
| Avisar disco com menos de | 10% livre | 1 a 50 | Vale para todos os servidores |
| Guardar eventos por | 90 dias | 1 a 3650 | Vale também para as medições de saúde |

**Cuidado com o prazo dos eventos.** Diminuí-lo apaga de vez o que passou do novo prazo, em até uma hora, e a tela pede uma confirmação. Um prazo maior ocupa mais disco. Os registros de acesso não são apagados.

Na mesma tela ficam os **servidores observados**: cadastrar, mudar o nome, desativar e trocar o token. Veja como em [uso.md](uso.md#observar-um-novo-servidor).

O tema claro ou escuro é escolha de cada pessoa, em **Sua conta**.

Ainda não são configuráveis: a janela de 2 minutos que junta o mesmo bloqueio visto por vários servidores e os limites de tentativas de login.
