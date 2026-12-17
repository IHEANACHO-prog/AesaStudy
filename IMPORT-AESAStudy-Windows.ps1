$ErrorActionPreference = 'Stop'
$ProjectUrl = 'https://tsimjqbfnwtnexvuzcqf.supabase.co'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Importer = Join-Path $Root 'scripts\import_academic_content.py'

Write-Host ''
Write-Host 'AESAStudy academic content importer' -ForegroundColor Cyan
Write-Host 'This imports the existing courses, topics, notes, questions, options and media metadata.'
Write-Host 'The secret key is entered locally and is not saved in this folder.'
Write-Host ''

if (-not (Test-Path $Importer)) {
    throw "Importer not found: $Importer. Extract the complete ZIP package first."
}

$python = Get-Command python -ErrorAction SilentlyContinue
if (-not $python) {
    $python = Get-Command py -ErrorAction SilentlyContinue
}
if (-not $python) {
    Write-Host 'Python 3 was not found. Install Python 3 from https://www.python.org/downloads/ and enable Add Python to PATH.' -ForegroundColor Yellow
    exit 2
}

Write-Host 'Supabase project:' $ProjectUrl
Write-Host ''
Write-Host 'In Supabase, open Project Settings > API Keys > Secret keys.'
Write-Host 'Copy the secret key beginning sb_secret_ (NOT the publishable key).' -ForegroundColor Yellow
Write-Host 'Do not send this key to anyone or put it in GitHub.'
Write-Host ''
$secure = Read-Host 'Paste the sb_secret_ key here (input is hidden)' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
$secret = $null
$exitCode = 1
try {
    $secret = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    $env:SUPABASE_URL = $ProjectUrl
    $env:SUPABASE_SECRET_KEY = $secret
    if ($python.Name -eq 'py.exe') {
        & py -3 $Importer
    } else {
        & python $Importer
    }
    $exitCode = $LASTEXITCODE
} finally {
    Remove-Item Env:\SUPABASE_URL -ErrorAction SilentlyContinue
    Remove-Item Env:\SUPABASE_SECRET_KEY -ErrorAction SilentlyContinue
    if ($ptr -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    }
    $secret = $null
}

if ($exitCode -eq 0) {
    Write-Host ''
    Write-Host 'Academic content import completed.' -ForegroundColor Green
} else {
    Write-Host ''
    Write-Host "Importer stopped with exit code $exitCode. Share the error text, but never share the secret key." -ForegroundColor Red
}
exit $exitCode
