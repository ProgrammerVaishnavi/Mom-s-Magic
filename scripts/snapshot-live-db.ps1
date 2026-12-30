# Mom's Magic — Masked Terminal Prompt Wrapper for Read-Only Live Snapshot
# Prompts securely for a temporary Supabase Personal Access Token (database_read scope).
# Input is hidden, NEVER echoed, NEVER saved to disk or shell history, and wiped immediately.

$ErrorActionPreference = "Stop"

$backupDir = Join-Path $env:USERPROFILE ".moms-magic-backups"
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
icacls $backupDir /inheritance:r /grant:r "${env:USERNAME}:(OI)(CI)F" | Out-Null

Write-Host ""
Write-Host "=== Mom's Magic Read-Only Live Snapshot (adrbdmqrhqnprvavxpio ONLY) ===" -ForegroundColor Cyan
Write-Host "Use a temporary fine-grained Supabase token with ONLY 'database_read' (read-only)."
Write-Host "Your token is hidden while typing/pasting and is NEVER saved to disk."
Write-Host ""

$secure = Read-Host -AsSecureString "Paste temporary Supabase access token (sbp_...) and press Enter"
$bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)

try {
  $plain = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
  if ([string]::IsNullOrWhiteSpace($plain)) {
    Write-Host "Aborted: no token entered." -ForegroundColor Yellow
    exit 1
  }
  $env:SUPABASE_TEMP_READ_TOKEN = $plain.Trim()
  $plain = $null

  node (Join-Path $PSScriptRoot "snapshot-live-db.js")
  exit $LASTEXITCODE
}
finally {
  Remove-Item Env:SUPABASE_TEMP_READ_TOKEN -ErrorAction SilentlyContinue
  if ($bstr -ne [IntPtr]::Zero) {
    [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
  if ($secure) {
    $secure.Dispose()
  }
}
