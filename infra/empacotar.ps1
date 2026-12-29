<#
.SYNOPSIS
  Monta os pacotes de instalação em dist/: um para o servidor Docker e outro para o agente.
.DESCRIPTION
  Rode em uma máquina com internet, Docker e Go. O servidor de destino não precisa de internet.
#>
param([string]$Versao)

$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    if (-not $Versao) { $Versao = (Get-Content servidor/package.json -Raw | ConvertFrom-Json).version }
    if ($Versao -notmatch '^[0-9A-Za-z][0-9A-Za-z._-]{0,40}$') { throw "Versão inválida: $Versao" }
    function Invoke-Passo([scriptblock]$Comando) {
        & $Comando
        if ($LASTEXITCODE -ne 0) { throw "Falhou: $Comando" }
    }

    foreach ($pasta in 'dist/servidor', 'dist/agente') {
        if (Test-Path $pasta) { Remove-Item $pasta -Recurse -Force }
        New-Item -ItemType Directory $pasta | Out-Null
    }

    Invoke-Passo { docker build --platform linux/amd64 -t "observador:$Versao" servidor }
    foreach ($imagem in 'postgres:17-alpine', 'caddy:2-alpine') { Invoke-Passo { docker pull -q --platform linux/amd64 $imagem } }
    Invoke-Passo { docker save -o dist/servidor/imagens.tar "observador:$Versao" postgres:17-alpine caddy:2-alpine }
    Copy-Item infra/servidor/* dist/servidor
    Copy-Item infra/servidor/.env.example dist/servidor
    [IO.File]::WriteAllText("$PWD/dist/servidor/VERSAO", "$Versao`n")
    Invoke-Passo { tar -czf "dist/observador-servidor-$Versao.tar.gz" -C dist/servidor . }

    $env:GOOS = 'windows'; $env:GOARCH = 'amd64'; $env:CGO_ENABLED = '0'
    Invoke-Passo { go -C agente build -trimpath -ldflags "-s -w -X main.versao=$Versao" -o ../dist/agente/observador-agente.exe . }
    Copy-Item infra/windows/*.ps1 dist/agente
    Compress-Archive dist/agente/* "dist/observador-agente-$Versao.zip" -Force

    Get-ChildItem dist -File -Filter "*$Versao*" | Where-Object Extension -in '.gz', '.zip' | ForEach-Object {
        '{0}  {1}' -f (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower(), $_.Name
    } | Tee-Object -Variable somas
    $somas | Set-Content dist/SHA256SUMS.txt -Encoding Ascii
}
finally { Pop-Location }
