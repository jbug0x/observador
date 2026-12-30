<#
.SYNOPSIS
  Instala ou atualiza o agente do Observador como serviço do Windows.
.EXAMPLE
  .\instalar-agente.ps1 -Servidor https://observador.exemplo.local -ArquivoCA .\ca.crt -Perfil controlador-de-dominio -Conta 'EXEMPLO\observador-svc$'
.EXAMPLE
  .\instalar-agente.ps1
  Em um servidor já instalado: troca só o programa e mantém configuração, token e ponto de leitura.
#>
#Requires -RunAsAdministrator
param(
    [ValidatePattern('^https://[A-Za-z0-9.-]+(:\d+)?$')][string]$Servidor,
    [string]$ArquivoCA,
    [ValidateSet('basico', 'impressao', 'arquivos', 'controlador-de-dominio')][string]$Perfil,
    # Conta gMSA, obrigatória em controladores de domínio. Sem ela, usa a conta virtual do serviço.
    [ValidatePattern('^[^\\]+\\[^\\]+\$$')][string]$Conta
)

$ErrorActionPreference = 'Stop'
$nome = 'Observador'
$programa = Join-Path $env:ProgramFiles 'Observador'
$dados = Join-Path $env:ProgramData 'Observador'
$exe = Join-Path $programa 'observador-agente.exe'
$yaml = Join-Path $dados 'agente.yaml'
$origem = Join-Path $PSScriptRoot 'observador-agente.exe'

function Invoke-Nativo([string]$Programa, [string[]]$Argumentos) {
    $saida = & $Programa @Argumentos
    if ($LASTEXITCODE -ne 0) { throw "$Programa $($Argumentos -join ' ') falhou ($LASTEXITCODE): $saida" }
}

# Direito "Fazer logon como um serviço": o Windows não o dá sozinho a uma gMSA.
function Grant-LogonComoServico([Security.Principal.SecurityIdentifier]$Sid) {
    if (-not ('Observador.Lsa' -as [type])) {
        Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
namespace Observador {
    public static class Lsa {
        [StructLayout(LayoutKind.Sequential)] struct Texto { public ushort Tamanho, Maximo; public IntPtr Dados; }
        [StructLayout(LayoutKind.Sequential)] struct Atributos { public int Tamanho; public IntPtr Raiz, Nome; public uint Opcoes; public IntPtr Seguranca, Qualidade; }
        [DllImport("advapi32.dll")] static extern uint LsaOpenPolicy(IntPtr sistema, ref Atributos a, uint acesso, out IntPtr politica);
        [DllImport("advapi32.dll")] static extern uint LsaAddAccountRights(IntPtr politica, byte[] sid, Texto[] direitos, uint total);
        [DllImport("advapi32.dll")] static extern uint LsaClose(IntPtr politica);
        [DllImport("advapi32.dll")] static extern int LsaNtStatusToWinError(uint situacao);
        static void Conferir(uint s) { if (s != 0) throw new Win32Exception(LsaNtStatusToWinError(s)); }
        public static void Conceder(byte[] sid, string direito) {
            var a = new Atributos(); a.Tamanho = Marshal.SizeOf(typeof(Atributos));
            IntPtr politica;
            Conferir(LsaOpenPolicy(IntPtr.Zero, ref a, 0x810, out politica)); // criar conta e consultar nomes
            var t = new Texto { Tamanho = (ushort)(direito.Length * 2), Maximo = (ushort)(direito.Length * 2 + 2), Dados = Marshal.StringToHGlobalUni(direito) };
            try { Conferir(LsaAddAccountRights(politica, sid, new[] { t }, 1)); }
            finally { Marshal.FreeHGlobal(t.Dados); LsaClose(politica); }
        }
    }
}
'@
    }
    $bytes = New-Object byte[] $Sid.BinaryLength
    $Sid.GetBinaryForm($bytes, 0)
    [Observador.Lsa]::Conceder($bytes, 'SeServiceLogonRight')
}

# --- Conferências, antes de mudar qualquer coisa
if (-not (Test-Path $origem)) { throw "Não encontrei $origem. Extraia o pacote inteiro e rode daqui." }
$servico = Get-Service $nome -ErrorAction SilentlyContinue
# Um serviço ainda em LocalSystem é sobra de uma instalação interrompida: falta definir a conta.
$contaAtual = if ($servico) { (Get-CimInstance Win32_Service -Filter "Name='$nome'").StartName }
$semConta = -not $servico -or $contaAtual -eq 'LocalSystem'
$novaConfiguracao = -not (Test-Path $yaml)
if ($novaConfiguracao -and -not ($Servidor -and $ArquivoCA -and $Perfil)) {
    throw 'Na primeira instalação, informe -Servidor, -ArquivoCA e -Perfil.'
}
if (-not $novaConfiguracao -and ($Servidor -or $ArquivoCA -or $Perfil)) {
    throw "Já existe configuração. Para mudar, edite $yaml e reinicie o serviço."
}
# 4 e 5: controlador de domínio.
$ehDC = (Get-CimInstance Win32_ComputerSystem).DomainRole -ge 4
if ($ehDC -and $semConta -and -not $Conta) {
    throw 'Em um controlador de domínio, informe -Conta. Crie-a antes com criar-conta-agente.ps1.'
}
if ($Conta) {
    try { $sidConta = ([Security.Principal.NTAccount]$Conta).Translate([Security.Principal.SecurityIdentifier]) }
    catch { throw "Conta não encontrada: $Conta. Se acabou de criá-la, espere a replicação do AD." }
}
if ($novaConfiguracao) {
    $ca = New-Object Security.Cryptography.X509Certificates.X509Certificate2 (Resolve-Path $ArquivoCA).Path
    if ($ca.HasPrivateKey) { throw 'Esse arquivo contém a chave privada da CA. Use só o certificado público.' }
    Write-Host "CA que será aceita: $($ca.Subject), válida até $($ca.NotAfter.ToString('dd/MM/yyyy'))"
    $seguro = Read-Host 'Cole o token deste servidor' -AsSecureString
    $token = (New-Object Net.NetworkCredential '', $seguro).Password.Trim()
    if ($token -notmatch '^obs_[\w-]{43}$') { throw 'Isso não é um token do Observador.' }
}

# --- Programa e serviço
if ($servico) {
    Stop-Service $nome
    $servico.WaitForStatus('Stopped', '00:00:30')
}
New-Item -ItemType Directory $programa, $dados -Force | Out-Null
Copy-Item $origem $exe -Force
if (-not $servico) {
    New-Service -Name $nome -BinaryPathName "`"$exe`"" -DisplayName 'Observador (agente)' -StartupType Manual `
        -Description 'Lê eventos selecionados do Windows e os envia ao Observador. Não altera nada neste servidor.' | Out-Null
}
# Em outra variável: a validação de -Conta, que só aceita gMSA, vale também para atribuições.
$contaServico = if ($Conta) { $Conta } elseif ($semConta) { "NT SERVICE\$nome" } else { $contaAtual }
if ($Conta) {
    Grant-LogonComoServico $sidConta
    Invoke-Nativo sc.exe @('config', $nome, 'obj=', $Conta)
    Invoke-Nativo sc.exe @('managedaccount', $nome, 'true')
}
elseif ($semConta) {
    Invoke-Nativo sc.exe @('config', $nome, 'obj=', $contaServico)
    $sidConta = ([Security.Principal.NTAccount]$contaServico).Translate([Security.Principal.SecurityIdentifier])
    # Leitores de Log de Eventos, pelo SID: o nome muda com o idioma.
    $grupo = ([Security.Principal.SecurityIdentifier]'S-1-5-32-573').Translate([Security.Principal.NTAccount]).Value.Split('\')[-1]
    if ((& net.exe localgroup $grupo) -notcontains $contaServico) { & net.exe localgroup $grupo $contaServico /add | Out-Null }
    if ((& net.exe localgroup $grupo) -notcontains $contaServico) { throw "Não foi possível incluir $contaServico em $grupo." }
}
else {
    $sidConta = ([Security.Principal.NTAccount]$contaServico).Translate([Security.Principal.SecurityIdentifier])
}
Invoke-Nativo sc.exe @('config', $nome, 'start=', 'delayed-auto')
Invoke-Nativo sc.exe @('failure', $nome, 'reset=', '86400', 'actions=', 'restart/60000/restart/60000/restart/300000')
Invoke-Nativo sc.exe @('failureflag', $nome, '1')

# --- Configuração, legível só por administradores e pela conta do agente
Invoke-Nativo icacls.exe @($dados, '/inheritance:r', '/grant:r', '*S-1-5-18:(OI)(CI)F', '*S-1-5-32-544:(OI)(CI)F', "*${sidConta}:(OI)(CI)M")
if ($novaConfiguracao) {
    $semBom = New-Object Text.UTF8Encoding $false
    Copy-Item $ArquivoCA (Join-Path $dados 'ca.crt') -Force
    $arquivoToken = Join-Path $dados 'token'
    [IO.File]::WriteAllText($arquivoToken, $token, $semBom)
    [IO.File]::WriteAllText($yaml, @"
# As opções estão em docs/configuracao.md.
servidor: $Servidor
arquivo_token: '$arquivoToken'
arquivo_ca: '$(Join-Path $dados 'ca.crt')'
perfil: $Perfil
"@, $semBom)
}
# O agente lê a própria configuração, mas não pode mudá-la.
foreach ($arquivo in 'token', 'ca.crt', 'agente.yaml') {
    Invoke-Nativo icacls.exe @((Join-Path $dados $arquivo), '/inheritance:r', '/grant:r', '*S-1-5-18:F', '*S-1-5-32-544:F', "*${sidConta}:R")
}

& $exe -verificar
if ($LASTEXITCODE -ne 0) { throw 'A conferência falhou. O serviço foi instalado, mas não iniciado.' }
try { Start-Service $nome }
catch {
    throw "O serviço não iniciou: $($_.Exception.Message) Se for falha de logon, confira se uma GPO define 'Fazer logon como um serviço' e inclua nela a conta $contaServico."
}
Start-Sleep 8
Get-Service $nome | Format-Table Name, Status, StartType -AutoSize
Get-Content (Join-Path $dados 'agente.log') -Tail 5 -Encoding UTF8
if ((Get-Service $nome).Status -ne 'Running') { throw 'O serviço parou. Veja o motivo no log acima.' }
Write-Host 'Agente instalado. Em até um minuto o servidor aparece na tela Servidores.'
