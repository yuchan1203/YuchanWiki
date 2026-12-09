# 유찬위키 실행: 창 없이 서버를 켜고, 내려받을 것이 있을 때만 로딩 창을 띄운다 (「유찬위키 실행.bat」이 부른다)
Set-Location (Split-Path $PSScriptRoot -Parent)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

function Show-Problem([string]$text) {
  [void][System.Windows.Forms.MessageBox]::Show($text, '유찬위키', 'OK', 'Error')
}

# package.json 의 패키지 중 아직 설치되지 않은 것이 있는지
function Test-Missing {
  $deps = (Get-Content package.json -Raw -Encoding UTF8 | ConvertFrom-Json).dependencies.PSObject.Properties.Name
  [bool]($deps | Where-Object { -not (Test-Path "node_modules/$_/package.json") })
}

function New-LoadingForm {
  $form = New-Object System.Windows.Forms.Form -Property @{
    Text = '유찬위키'; ClientSize = '360,100'; StartPosition = 'CenterScreen'
    FormBorderStyle = 'FixedDialog'; ControlBox = $false; TopMost = $true
    Font = New-Object System.Drawing.Font('맑은 고딕', 10)
  }
  $label = New-Object System.Windows.Forms.Label -Property @{
    Text = '필요한 파일을 내려받는 중입니다…'; Location = '20,20'; AutoSize = $true
  }
  $bar = New-Object System.Windows.Forms.ProgressBar -Property @{
    Style = 'Marquee'; MarqueeAnimationSpeed = 30; Location = '20,55'; Size = '320,22'
  }
  $form.Controls.AddRange(@($label, $bar))
  $form
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Show-Problem 'Node.js 가 설치되어 있지 않습니다. nodejs.org 에서 설치한 뒤 다시 실행해 주세요.'
  exit 1
}

if (Test-Missing) {
  $log = Join-Path $env:TEMP 'yuchan-wiki-install.log'
  $form = New-LoadingForm
  $form.Show()
  $npm = Start-Process cmd.exe -ArgumentList "/c npm install --no-audit --no-fund > `"$log`" 2>&1" -NoNewWindow -PassThru
  while (-not $npm.HasExited) {
    [System.Windows.Forms.Application]::DoEvents()
    Start-Sleep -Milliseconds 30
  }
  $form.Close()
  if (Test-Missing) {
    Show-Problem "필요한 파일을 내려받지 못했습니다. 인터넷 연결을 확인하고 다시 실행해 주세요.`n`n기록: $log"
    exit 1
  }
}

# 이미 켜져 있는 위키 서버를 끈다. 그래야 다시 실행할 때마다 고친 코드가 바로 반영된다
function Stop-OldServer {
  $port = if ($env:PORT) { [int]$env:PORT } else { 4567 }
  $listen = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $listen) { return }
  # 같은 포트를 쓰는 다른 프로그램은 건드리지 않는다
  $server = Get-CimInstance Win32_Process -Filter "ProcessId=$($listen.OwningProcess)"
  if ($server.Name -ne 'node.exe' -or $server.CommandLine -notmatch 'app[\\/]server\.js') { return }
  try { $page = (Invoke-WebRequest "http://127.0.0.1:$port/" -TimeoutSec 3).Content } catch { return }
  if ($page -notmatch '유찬위키') { return }
  # 예전 실행 스크립트를 먼저 끝낸다. 남겨 두면 서버가 꺼진 것을 오류로 알고 알림 창을 띄운다
  $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($server.ParentProcessId)"
  if ($parent.Name -eq 'pwsh.exe' -and $parent.CommandLine -match 'launch\.ps1') {
    Stop-Process -Id $parent.ProcessId -Force -ErrorAction SilentlyContinue
  }
  Stop-Process -Id $server.ProcessId -Force -ErrorAction SilentlyContinue
  Wait-Process -Id $server.ProcessId -Timeout 5 -ErrorAction SilentlyContinue
}
Stop-OldServer

# --auto-exit: 위키 화면을 모두 닫고 몇 분이 지나면 서버가 스스로 꺼진다
$errors = Join-Path $env:TEMP 'yuchan-wiki-error.log'
& node app/server.js --open --auto-exit 2> $errors
if ($LASTEXITCODE -ne 0) { Show-Problem "위키 서버가 오류로 멈췄습니다.`n`n기록: $errors" }
