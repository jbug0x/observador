<#
.SYNOPSIS
  Cria a conta de serviço (gMSA) usada pelo agente nos controladores de domínio.
.DESCRIPTION
  Rode uma vez, em um controlador de domínio, como administrador do domínio.
  A conta não tem senha conhecida, não é administradora e só pode ler os logs de eventos.
#>
#Requires -RunAsAdministrator
#Requires -Modules ActiveDirectory
param(
    # O AD limita o nome a 15 caracteres.
    [ValidatePattern('^[A-Za-z][A-Za-z0-9-]{0,14}$')][string]$Nome = 'observador-svc',
    # Pasta ou OU da conta no AD. Sem ela, usa "Managed Service Accounts" ou a pasta de usuários.
    [string]$Caminho
)

$ErrorActionPreference = 'Stop'
$dominio = Get-ADDomain
$dc = $dominio.PDCEmulator

if (-not (Get-KdsRootKey | Where-Object EffectiveTime -le (Get-Date))) {
    throw @'
O domínio não tem uma chave raiz KDS em vigor, necessária para contas gMSA.
Para criar, rode uma vez:  Add-KdsRootKey -EffectiveImmediately
Depois espere 10 horas, o prazo que o Windows dá para a chave chegar a todos os controladores.
'@
}

$conta = Get-ADServiceAccount -Filter "Name -eq '$Nome'" -Server $dc
if ($conta) {
    Write-Host "A conta $Nome já existe."
}
else {
    if (-not $Caminho) {
        # Em alguns domínios a pasta padrão foi apagada, e o Windows não escolhe outra sozinho.
        $padrao = Get-ADObject -Server $dc -SearchBase $dominio.DistinguishedName -SearchScope OneLevel `
            -LDAPFilter '(&(objectClass=container)(name=Managed Service Accounts))'
        $Caminho = if ($padrao) { $padrao.DistinguishedName } else { $dominio.UsersContainer }
    }
    # Só os controladores de domínio conseguem usar a conta (grupo de RID 516).
    New-ADServiceAccount -Name $Nome -Path $Caminho -Server $dc -DNSHostName "$Nome.$($dominio.DNSRoot)" `
        -Description 'Agente do Observador: só lê logs de eventos' `
        -PrincipalsAllowedToRetrieveManagedPassword "$($dominio.DomainSID)-516" `
        -KerberosEncryptionType AES128, AES256
    $conta = Get-ADServiceAccount -Filter "Name -eq '$Nome'" -Server $dc
    Write-Host "Conta $Nome criada em $Caminho."
}

# Leitores de Log de Eventos, pelo SID: o nome muda com o idioma.
$leitores = 'S-1-5-32-573'
if ((Get-ADGroup $leitores -Server $dc -Properties member).member -notcontains $conta.DistinguishedName) {
    Add-ADGroupMember -Identity $leitores -Members $conta -Server $dc
    Write-Host 'Conta incluída em Leitores de Log de Eventos.'
}
Write-Host "Pronto. No instalador do agente, use: -Conta '$($dominio.NetBIOSName)\$($conta.SamAccountName)'"
Write-Host 'Nos outros controladores, espere a replicação do AD antes de instalar.'
