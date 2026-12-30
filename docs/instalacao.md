# Instalação

O Observador tem duas partes: o **servidor**, que roda em Docker no Linux, e o **agente**, instalado em cada Windows observado. Nos exemplos, troque `observador.exemplo.local` e `EXEMPLO` pelos nomes da sua rede.

**Situação:** o servidor foi testado de ponta a ponta em um Linux isolado, sem internet. O instalador do agente foi usado em controladores de domínio com Windows Server 2025. Mesmo assim, comece por um laboratório ou por um só servidor.

## O que é preciso

- **Para montar os pacotes:** um computador com internet, Docker, Go e PowerShell.
- **Servidor:** Linux de 64 bits com Docker e o plugin Compose, `openssl`, 1,5 GB de memória livre e a porta 443 livre. O disco depende do volume de eventos. Não precisa de internet.
- **DNS:** um nome interno apontando para o servidor.
- **Certificado:** uma autoridade certificadora (CA) interna. Quem não tem pode criar uma, como mostrado abaixo.

## 1. Montar os pacotes

Na raiz do repositório:

```powershell
.\infra\empacotar.ps1
```

Em `dist/` ficam `observador-servidor-<versão>.tar.gz`, `observador-agente-<versão>.zip` e `SHA256SUMS.txt`, para conferir se chegaram inteiros.

## 2. Preparar o servidor

Copie o pacote para o servidor e extraia:

```bash
sudo mkdir -p /opt/observador
sudo chown "$USER" /opt/observador
tar -xzf observador-servidor-0.1.0.tar.gz -C /opt/observador
cd /opt/observador
```

## 3. Certificado

Crie a chave e o pedido no servidor. A chave privada não sai dele:

```bash
bash certificado.sh pedido observador.exemplo.local
```

Leve só o `certificados/novo.csr` à CA.

**Com o AD CS (CA do Windows)**, em um computador com acesso à CA:

```powershell
certreq -submit -attrib "CertificateTemplate:WebServer" novo.csr novo.cer
certutil "-ca.cert" ca.cer
```

**Sem CA interna**, em um computador seguro que não seja o servidor. Guarde bem o `ca/ca.key`:

```bash
bash infra/ca-propria.sh criar exemplo.local
bash infra/ca-propria.sh assinar novo.csr
```

Depois distribua o certificado público da CA aos computadores da equipe por GPO, em *Autoridades de Certificação Raiz Confiáveis*. Com o AD CS isso normalmente já está feito.

Leve o certificado e o da CA ao servidor. O comando confere o nome, a validade e a chave antes de instalar:

```bash
bash certificado.sh instalar novo.cer ca.cer
```

## 4. Instalar o servidor

```bash
bash instalar.sh observador.exemplo.local
```

O comando cria o `.env` com uma senha nova para o banco, carrega as imagens e só termina quando tudo responde. Só a porta 443 é aberta.

Crie o primeiro administrador. A senha temporária mostrada é trocada no primeiro acesso:

```bash
docker compose run --rm ferramentas criar-admin <login> "<Nome>"
```

Abra `https://observador.exemplo.local`.

## 5. Preparar o Windows

Faça uma vez, em um controlador de domínio, como administrador do domínio, com o pacote do agente extraído.

**Auditoria.** Cria a GPO que faz o Windows registrar bloqueios, falhas e mudanças:

```powershell
.\configurar-auditoria.ps1
```

**Conta do agente (gMSA).** Só lê logs, não é administradora e não tem senha conhecida:

```powershell
.\criar-conta-agente.ps1
```

Se o domínio não tiver uma chave raiz KDS, o script para e mostra como criar. Depois de criá-la, é preciso esperar 10 horas.

Se o Windows recusar a execução dos scripts, libere só na janela atual: `Set-ExecutionPolicy -Scope Process Bypass`.

## 6. Instalar o agente

Em **Configurações**, cadastre cada Windows e copie o token, mostrado uma única vez. Também dá para cadastrar pelo servidor Docker:

```bash
docker compose run --rm ferramentas criar-servidor DC01
```

No Windows, como administrador, com o `ca.crt` da pasta `certificados` do servidor:

```powershell
.\instalar-agente.ps1 -Servidor https://observador.exemplo.local -ArquivoCA .\ca.crt -Perfil controlador-de-dominio -Conta 'EXEMPLO\observador-svc$'
```

O token é pedido na tela, para não ficar no histórico. Em servidores que não são controladores de domínio, deixe `-Conta` de fora: o agente usa uma conta virtual própria. Escolha o perfil conforme a função:

| Servidor | Perfil |
|---|---|
| Impressão | `-Perfil impressao` |
| Arquivos | `-Perfil arquivos` |
| Outros | `-Perfil basico` |

Em até um minuto o servidor aparece em **Servidores**. O log fica em `C:\ProgramData\Observador\agente.log`.

**Falha de logon ao iniciar:** alguma GPO define *Fazer logon como um serviço*. Inclua a conta do agente nela.

## Dia a dia

### Backup

O `backup.sh` guarda as cópias em `backups/` e apaga as de mais de 14 dias. Para rodar todo dia às 2h, use `crontab -e`:

```
0 2 * * * bash /opt/observador/backup.sh >> /opt/observador/backups/backup.txt 2>&1
```

Rode o `backup.sh` uma vez antes, para a pasta existir. Copie os arquivos também para fora do servidor e restrinja o acesso: eles contêm os mesmos dados pessoais do banco. Guarde à parte o `.env` e a pasta `certificados`.

### Restaurar

```bash
bash restaurar.sh backups/observador-AAAAMMDD-HHMMSS.dump
```

A cópia é montada em separado e só substitui o banco atual se estiver inteira. O banco substituído fica guardado como `observador_anterior`, até a próxima restauração. Eventos recebidos depois da cópia não são reenviados pelos agentes.

### Atualizar

Extraia o pacote novo na mesma pasta e rode `bash instalar.sh`. Ele faz um backup antes. O `.env`, os certificados e os dados são mantidos.

Nos servidores Windows, extraia o pacote novo e rode `.\instalar-agente.ps1` sem opções.

### Trocar o token

Em **Configurações**, abra o servidor e use **Trocar token**. No Windows, em um PowerShell como administrador, grave o novo e reinicie o agente:

```powershell
$token = Read-Host 'Token novo'
[IO.File]::WriteAllText('C:\ProgramData\Observador\token', $token.Trim())
Restart-Service Observador
```

Enquanto o agente está com o token antigo, os eventos esperam no log do Windows.

### Renovar o certificado

Se o certificado vencer, os agentes param de enviar até a troca. Os eventos esperam no log do Windows, enquanto couberem. Para ver a validade:

```bash
bash certificado.sh situacao
```

Para renovar, repita o passo 3. Com a mesma CA, nada muda nos agentes.

### Remover o agente

```powershell
Stop-Service Observador
sc.exe delete Observador
Remove-Item 'C:\Program Files\Observador', C:\ProgramData\Observador -Recurse
```
