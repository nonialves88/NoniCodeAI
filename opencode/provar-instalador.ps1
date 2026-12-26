# Instala, usa e desinstala numa maquina descartavel. Nao rode no computador de trabalho: apaga o comando nonicode.
param([Parameter(Mandatory)][string]$Pacote, [string]$Fotos = "$env:TEMP\fotos")
$ErrorActionPreference = 'Stop'
if (-not $env:CI) { throw 'So roda no GitHub Actions.' }
function Assert-Que([bool]$certo, [string]$oque) { if (-not $certo) { throw "FALHOU: $oque" }; "ok  $oque" }

$versao = (Get-Content "$PSScriptRoot\base.json" -Raw | ConvertFrom-Json).versao
$raiz = "$env:LOCALAPPDATA\Programs\br.noni.nonicodeai"
$comando = "$env:LOCALAPPDATA\Microsoft\WindowsApps\nonicode.cmd"
$atalho = "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\NoniCodeAI.lnk"
$registro = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
New-Item -ItemType Directory -Force $Fotos | Out-Null

# Vizinhos que a instalacao nao pode tocar: a versao antiga e o OpenCode.
$vizinhos = "$env:LOCALAPPDATA\Programs\nonicodeai\antigo.txt", "$env:LOCALAPPDATA\Programs\ai.opencode.desktop\OpenCode.exe"
foreach ($v in $vizinhos) { New-Item -ItemType Directory -Force (Split-Path $v) | Out-Null; Set-Content $v 'intacto' }

# O OpenCode costuma estar aberto, com a porta dele ocupada.
$openCode = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 28894)
$openCode.Start()

$p = Start-Process "$Pacote\NoniCodeAI-$versao-instalar.exe" -ArgumentList '--silent', '--log', "$Fotos\instalacao.log" -Wait -PassThru
Get-Content "$Fotos\instalacao.log"
Assert-Que ($p.ExitCode -eq 0) 'instalou sem erro'
Assert-Que (Test-Path "$raiz\opencode-desktop.exe") "programa em $raiz"
Assert-Que (Test-Path $atalho) 'atalho no menu Iniciar'
$item = Get-ItemProperty $registro | Where-Object { $_.DisplayName -like 'NoniCodeAI*' }
Assert-Que ($item.DisplayVersion -eq $versao) 'aparece em Aplicativos com a versao certa'
Assert-Que (-not (Test-Path 'HKCU:\Software\Classes\opencode')) 'nao registrou o endereco opencode://'
$dito = (& $comando --version | Out-String).Trim()
Assert-Que ($dito -match [regex]::Escape($versao)) "comando nonicode responde: $dito"

$modelos = (& $comando models | Out-String)
Assert-Que ($modelos -match 'jarvis') 'o motor sobe com a porta do OpenCode ocupada e oferece o JARVIS'

Get-Content $comando
$janela = Start-Process "$raiz\opencode-desktop.exe" -PassThru
Start-Sleep 25
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$t = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$foto = New-Object System.Drawing.Bitmap $t.Width, $t.Height
[System.Drawing.Graphics]::FromImage($foto).CopyFromScreen(0, 0, 0, 0, $foto.Size)
$foto.Save("$Fotos\janela.png")
Assert-Que (-not $janela.HasExited) 'a janela continua aberta'
Assert-Que ([bool](Get-Process opencode-cli -ErrorAction SilentlyContinue)) 'o motor embutido subiu'
Assert-Que (Test-Path "$env:USERPROFILE\.config\nonicodeai") 'ajustes na pasta propria'
Assert-Que (-not (Test-Path "$env:USERPROFILE\.config\opencode")) 'nao criou ajustes do OpenCode'
Get-Process opencode-desktop, opencode-cli -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 3

Assert-Que ($item.QuietUninstallString -eq "`"$raiz\opencode-desktop.exe`" --uninstall --quiet") 'o Windows sabe desinstalar'
Start-Process "$raiz\opencode-desktop.exe" -ArgumentList '--uninstall', '--quiet', '--log', "$Fotos\desinstalacao.log" -Wait
for ($i = 0; $i -lt 30 -and ((Test-Path "$raiz\opencode-desktop.exe") -or (Test-Path $comando)); $i++) { Start-Sleep 1 }
Get-Content "$Fotos\desinstalacao.log"
if (Test-Path $comando) { Get-Content $comando }
Assert-Que (-not (Test-Path "$raiz\opencode-desktop.exe")) 'desinstalou o programa'
Assert-Que (-not (Test-Path $comando)) 'tirou o comando nonicode'
foreach ($v in $vizinhos) { Assert-Que ((Get-Content $v) -eq 'intacto') "nao mexeu em $v" }
