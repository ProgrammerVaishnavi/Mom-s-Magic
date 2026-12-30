# Mom's Magic — Masked Local Prompt Wrapper for Staging Password Reset
# Prompts securely for a temporary moms-magic-staging secret key (NEVER echoed,
# NEVER written to disk or history), runs scripts/reset-staging-passwords.js,
# and clears memory immediately afterward.

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "=== Mom's Magic Staging Password Reset (cgoyeohykdtbfceiyluc ONLY) ===" -ForegroundColor Cyan
Write-Host "Do NOT enter the LIVE production (adrbdmqrhqnprvavxpio) key."
Write-Host "Your key is hidden while typing/pasting and is NEVER saved to disk."
Write-Host ""

$secure = Read-Host -AsSecureString "Paste temporary moms-magic-staging secret key and press Enter"
$bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)

try {
  $plain = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
  if ([string]::IsNullOrWhiteSpace($plain)) {
    Write-Host "Aborted: no key entered." -ForegroundColor Yellow
    exit 1
  }
  $env:STAGING_TEMP_SECRET_KEY = $plain.Trim()
  $plain = $null

  node (Join-Path $PSScriptRoot "reset-staging-passwords.js")
  exit $LASTEXITCODE
}
finally {
  Remove-Item Env:STAGING_TEMP_SECRET_KEY -ErrorAction SilentlyContinue
  if ($bstr -ne [IntPtr]::Zero) {
    [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
  if ($secure) {
    $secure.Dispose()
  }
}
