<#
.SYNOPSIS
  Cria a GPO de auditoria recomendada pelo Observador e a vincula aos controladores de domínio.
.DESCRIPTION
  Rode em um controlador de domínio, como administrador do domínio. A GPO só é vinculada no fim:
  se algo falhar antes, nada muda nos servidores.
  Para desfazer, remova o vínculo da GPO na OU Domain Controllers.
#>
#Requires -RunAsAdministrator
#Requires -Modules GroupPolicy, ActiveDirectory
param([string]$Nome = 'Observador - Auditoria dos DCs')

$ErrorActionPreference = 'Stop'

# 1 = êxito, 3 = êxito e falha. O código identifica a subcategoria em qualquer idioma.
$subcategorias = @(
    @('Credential Validation', '923F', 3),
    @('Kerberos Authentication Service', '9242', 3),
    @('Kerberos Service Ticket Operations', '9240', 1),
    @('Computer Account Management', '9236', 3),
    @('Security Group Management', '9237', 3),
    @('User Account Management', '9235', 3),
    @('Directory Service Access', '923B', 1),
    @('Directory Service Changes', '923C', 1),
    @('Account Lockout', '9217', 3),
    @('Logoff', '9216', 1),
    @('Logon', '9215', 3),
    @('Network Policy Server', '9243', 3),
    @('Special Logon', '921B', 1),
    @('Audit Policy Change', '922F', 3),
    @('Authentication Policy Change', '9230', 1),
    @('Other System Events', '9214', 3),
    @('Security State Change', '9210', 1),
    @('System Integrity', '9212', 3)
)
$texto = @{ 1 = 'Success'; 3 = 'Success and Failure' }
$linhas = @('Machine Name,Policy Target,Subcategory,Subcategory GUID,Inclusion Setting,Exclusion Setting,Setting Value')
foreach ($s in $subcategorias) {
    $linhas += ',System,Audit {0},{{0cce{1}-69ae-11d9-bed3-505054503030}},{2},,{3}' -f $s[0], $s[1].ToLower(), $texto[$s[2]], $s[2]
}

# Tudo no mesmo servidor, para não depender da replicação no meio do caminho.
$dominio = Get-ADDomain
$dc = $dominio.PDCEmulator
if (Get-GPO -All -Server $dc | Where-Object DisplayName -eq $Nome) {
    throw "Já existe uma GPO chamada '$Nome'. Nada foi alterado."
}

$gpo = New-GPO -Name $Nome -Server $dc -Comment 'Auditoria usada pelo Observador.'
# Faz a auditoria avançada prevalecer sobre a antiga.
$null = Set-GPRegistryValue -Guid $gpo.Id -Server $dc -Key 'HKLM\System\CurrentControlSet\Control\Lsa' `
    -ValueName 'SCENoApplyLegacyAuditPolicy' -Type DWord -Value 1

$id = $gpo.Id.ToString('B').ToUpper()
$pasta = "\\$dc\SYSVOL\$($dominio.DNSRoot)\Policies\$id"
$auditoria = Join-Path $pasta 'Machine\Microsoft\Windows NT\Audit'
$null = New-Item -ItemType Directory -Force -Path $auditoria
Set-Content -Path (Join-Path $auditoria 'audit.csv') -Value $linhas -Encoding Ascii

# Avisa os servidores de que a GPO contém auditoria avançada e aumenta a versão dela.
$dn = "CN=$id,CN=Policies,$($dominio.SystemsContainer)"
$objeto = Get-ADObject -Identity $dn -Server $dc -Properties gPCMachineExtensionNames, versionNumber
$extensoes = "$($objeto.gPCMachineExtensionNames)" + '[{F3CCC681-B74C-4060-9F26-CD84525DCA2A}{0F3F3735-573D-9804-99E4-AB2A69BA5FD4}]'
$versao = $objeto.versionNumber + 1
$ini = Join-Path $pasta 'GPT.INI'
$conteudo = (Get-Content -Path $ini -Raw) -replace '(?im)^Version=\d+', "Version=$versao"
Set-Content -Path $ini -Value $conteudo -Encoding Ascii -NoNewline
Set-ADObject -Identity $dn -Server $dc -Replace @{ gPCMachineExtensionNames = $extensoes; versionNumber = $versao }

$pronta = Get-GPO -Guid $gpo.Id -Server $dc
if ($pronta.Computer.DSVersion -ne $pronta.Computer.SysvolVersion) {
    throw "A GPO foi criada, mas ficou inconsistente. Ela não foi vinculada: apague '$Nome' e tente de novo."
}

$null = New-GPLink -Guid $gpo.Id -Server $dc -Target $dominio.DomainControllersContainer -LinkEnabled Yes -Order 1
Write-Host "GPO '$Nome' criada e vinculada a $($dominio.DomainControllersContainer)."
Write-Host "Em cada controlador de domínio, rode: gpupdate /force"
