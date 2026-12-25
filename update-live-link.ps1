[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'

$root = $PSScriptRoot
if (-not $root) { $root = Split-Path -Parent $MyInvocation.MyCommand.Path }
$jsonPath = Join-Path $root 'public\live.json'

function Write-Head($text) { Write-Host ''; Write-Host $text -ForegroundColor Cyan }
function Write-Ok($text) { Write-Host $text -ForegroundColor Green }
function Write-Warn($text) { Write-Host $text -ForegroundColor Yellow }
function Write-Bad($text) { Write-Host $text -ForegroundColor Red }

function Invoke-NativeLogged {
  param([string]$Exe, [string[]]$Arguments)
  $parts = @()
  foreach ($arg in $Arguments) {
    if ($arg -match '[\s"]') { $parts += '"' + ($arg -replace '"', '\"') + '"' } else { $parts += $arg }
  }
  $line = "$Exe $($parts -join ' ') 2>&1"
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $output = & cmd.exe /d /s /c $line
    $code = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prevEap
  }
  if ($output) { $output | ForEach-Object { Write-Host $_ } }
  return $code
}

Write-Host ''
Write-Host 'WarQ demo - update the live project link' -ForegroundColor White
Write-Host "Repository folder: $root" -ForegroundColor DarkGray

$currentUrl = ''
$currentEmail = ''
$currentPassword = ''
if (Test-Path -LiteralPath $jsonPath) {
  try {
    $existing = Get-Content -LiteralPath $jsonPath -Raw | ConvertFrom-Json
    $currentUrl = ([string]$existing.url).Trim()
    $currentEmail = ([string]$existing.email).Trim()
    $currentPassword = [string]$existing.password
  } catch {
    Write-Warn 'The existing public\live.json could not be read and will be replaced.'
  }
} else {
  Write-Warn 'public\live.json does not exist yet; it will be created.'
}

Write-Head 'Cloudflare tunnel link'
while ($true) {
  $hint = if ($currentUrl) { "Cloudflare tunnel link [Enter keeps $currentUrl]" } else { 'Cloudflare tunnel link (must start with https://)' }
  $reply = Read-Host $hint
  if ($null -eq $reply) { Write-Bad 'No input was received. Run the script from a console window.'; exit 1 }
  if ([string]::IsNullOrWhiteSpace($reply)) {
    if ($currentUrl) { $link = $currentUrl; break }
    Write-Warn 'A link is required. It must start with https://'
    continue
  }
  $candidate = $reply.Trim()
  if ($candidate -notlike 'https://*') {
    Write-Warn 'The link must start with https:// - please try again.'
    continue
  }
  $link = $candidate
  break
}

Write-Head 'Login email'
while ($true) {
  $hint = if ($currentEmail) { "Login email [Enter keeps $currentEmail]" } else { 'Login email' }
  $reply = Read-Host $hint
  if ($null -eq $reply) { Write-Bad 'No input was received. Run the script from a console window.'; exit 1 }
  if ([string]::IsNullOrWhiteSpace($reply)) {
    if ($currentEmail) { $email = $currentEmail; break }
    Write-Warn 'An email is required.'
    continue
  }
  $email = $reply.Trim()
  break
}

Write-Head 'Login password'
$password = $currentPassword
$hint = if ($currentPassword) { 'Login password [Enter keeps the current one]' } else { 'Login password' }
$reply = Read-Host $hint
if ($null -eq $reply) { Write-Bad 'No input was received. Run the script from a console window.'; exit 1 }
if (-not [string]::IsNullOrWhiteSpace($reply)) {
  $password = $reply
}
if ([string]::IsNullOrEmpty($password)) {
  Write-Warn 'No password was entered and none was stored. The password line will be empty.'
}

Write-Head 'Checking GitHub access'
$authCode = Invoke-NativeLogged -Exe 'gh' -Arguments @('auth', 'status')
if ($authCode -ne 0) {
  Write-Bad 'gh is not signed in or not working. Run "gh auth login" once, then run this script again.'
  exit 1
}

$slug = ''
try {
  $slugRaw = (& gh repo view --json nameWithOwner -q .nameWithOwner 2>$null | Select-Object -First 1)
  if ($slugRaw -match '^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$') { $slug = $slugRaw }
} catch {
  $slug = ''
}
if (-not $slug) {
  $slug = 'null0xlab/warq-demo'
}
$owner, $repo = $slug.Split('/')
$siteUrl = "https://$owner.github.io/$repo/"
$liveJsonUrl = "$siteUrl" + 'live.json'

Write-Head 'Writing public\live.json'
$urlToken = ConvertTo-Json -InputObject $link
$emailToken = ConvertTo-Json -InputObject $email
$passwordToken = ConvertTo-Json -InputObject $password
$nl = "`r`n"
$jsonText = "{$nl  `"url`": $urlToken,$nl  `"email`": $emailToken,$nl  `"password`": $passwordToken$nl}$nl"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($jsonPath, $jsonText, $utf8NoBom)
Write-Ok "Wrote $jsonPath"
Write-Host "  url     : $link"
Write-Host "  email   : $email"
Write-Host '  password: (hidden)'

$pushed = $false
Push-Location $root
try {
  $branch = [string](& git rev-parse --abbrev-ref HEAD 2>$null | Select-Object -First 1)
  $branch = $branch.Trim()
  if ($branch -ne 'main') {
    Write-Bad "The demo repository is on '$branch', but it deploys from 'main'. Switch to main and run this script again."
    exit 1
  }

  $addCode = Invoke-NativeLogged -Exe 'git' -Arguments @('add', '--', 'public/live.json')
  if ($addCode -ne 0) {
    Write-Bad 'Could not stage public\live.json.'
    exit 1
  }
  $staged = [string]((& git diff --cached --name-only -- public/live.json 2>$null) -join ' ')
  if (-not $staged.Trim()) {
    Write-Warn 'public\live.json already matches these values; nothing new to commit.'
    $pushed = $true
  } else {
    Write-Head 'Committing and pushing'
    $commitCode = Invoke-NativeLogged -Exe 'git' -Arguments @('commit', '-m', 'Update live demo tunnel link and credentials')
    if ($commitCode -ne 0) {
      Write-Bad 'The commit failed. Nothing was pushed.'
      exit 1
    }
    $commit = ([string](& git rev-parse --short HEAD 2>$null | Select-Object -First 1)).Trim()
    $pushCode = Invoke-NativeLogged -Exe 'git' -Arguments @('-c', 'credential.helper=!gh auth git-credential', 'push', 'origin', 'main')
    if ($pushCode -ne 0) {
      Write-Bad 'The push failed. The local commit was created but the public site was not updated.'
      Write-Host "Commit kept locally: $commit"
      exit 1
    }
    Write-Ok "Pushed commit $commit to $slug (main)."
    $pushed = $true
  }
} finally {
  Pop-Location
}

if (-not $pushed) {
  Write-Bad 'Nothing was pushed, so the public site was not updated.'
  Write-Host ''
  Write-Host '  Public demo: ' -NoNewline; Write-Host $siteUrl -ForegroundColor White
  exit 1
}

$runUrl = ''
try {
  $headSha = ([string](& git rev-parse HEAD 2>$null | Select-Object -First 1)).Trim()
  Start-Sleep -Seconds 4
  $runRaw = [string](& gh run list --commit $headSha --limit 1 --json url -q '.[0].url' 2>$null | Select-Object -First 1)
  if ($runRaw -match '^https://') { $runUrl = $runRaw }
} catch {
  $runUrl = ''
}
if ($runUrl) { Write-Host "GitHub Actions build: $runUrl" -ForegroundColor DarkGray }

function Get-RemoteLive($url) {
  $bust = [Guid]::NewGuid().ToString('N')
  $response = Invoke-WebRequest -UseBasicParsing -Uri ("$url" + "?v=$bust") -Headers @{
    'Cache-Control' = 'no-cache'
    'Pragma'        = 'no-cache'
  } -TimeoutSec 30
  return ($response.Content | ConvertFrom-Json)
}

function Test-LiveMatches($remote, $wantUrl, $wantEmail, $wantPassword) {
  if (-not $remote) { return $false }
  $rUrl = ([string]$remote.url).Trim()
  $rEmail = ([string]$remote.email).Trim()
  $rPassword = [string]$remote.password
  return ($rUrl -eq $wantUrl -and $rEmail -eq $wantEmail -and $rPassword -eq $wantPassword)
}

Write-Head 'Waiting for the public site to serve the new values'
Write-Host "Watching $liveJsonUrl (builds usually take 1-3 minutes)..." -ForegroundColor DarkGray
$deadline = (Get-Date).AddMinutes(10)
$published = $false
$lastError = ''
while ((Get-Date) -lt $deadline) {
  try {
    $remote = Get-RemoteLive $liveJsonUrl
    if (Test-LiveMatches $remote $link $email $password) { $published = $true; break }
    $lastError = "The site is still serving: $(([string]$remote.url).Trim())"
  } catch {
    $lastError = $_.Exception.Message
  }
  $remaining = [int](($deadline - (Get-Date)).TotalSeconds)
  Write-Host ("  still deploying... {0}s left" -f $remaining) -ForegroundColor DarkGray
  Start-Sleep -Seconds 10
}

Write-Host ''
if ($published) {
  Write-Ok 'SUCCESS: the public demo now serves the new live project link.'
  Write-Host ''
  Write-Host '  Public demo  : ' -NoNewline; Write-Host $siteUrl -ForegroundColor White
  Write-Host '  Live project : ' -NoNewline; Write-Host $link -ForegroundColor White
  Write-Host '  Live data    : ' -NoNewline; Write-Host $liveJsonUrl -ForegroundColor White
  Write-Host '  Login email  : ' -NoNewline; Write-Host $email -ForegroundColor White
  Write-Host ''
  Write-Host 'Open the demo and click "Open the live project" on the welcome card.' -ForegroundColor DarkGray
  exit 0
}

Write-Bad 'ERROR: the public site did not serve the new values within 10 minutes.'
if ($lastError) { Write-Host "  Last check: $lastError" }
Write-Host '  The commit was pushed, so the build may still be running or may have failed.'
Write-Host '  Check the Actions tab and the public demo.'
Write-Host ''
Write-Host '  Public demo  : ' -NoNewline; Write-Host $siteUrl -ForegroundColor White
Write-Host '  Live data    : ' -NoNewline; Write-Host $liveJsonUrl -ForegroundColor White
exit 1
