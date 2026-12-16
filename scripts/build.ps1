<#
.SYNOPSIS
  Compile a MICTO LaTeX document cleanly with pdfLaTeX (2 passes for letterhead overlays, TOC, and page counts).
.EXAMPLE
  .\scripts\build.ps1 -File templates\01-official-letter.tex
  .\scripts\build.ps1 -File docs\bpls-gateway-upgrade\main.tex -Clean
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$File,

  [switch]$Clean
)

$ErrorActionPreference = 'Stop'
$kitRoot = Split-Path -Parent $PSScriptRoot
$stylesDir = Join-Path $kitRoot 'styles'

$resolved = Resolve-Path $File
$texDir   = Split-Path -Parent $resolved.Path
$texName  = Split-Path -Leaf $resolved.Path
$baseName = [System.IO.Path]::GetFileNameWithoutExtension($texName)

# Ensure pdflatex finds styles/micto-doc.sty from anywhere in the kit
$prevTexInputs = $env:TEXINPUTS
$env:TEXINPUTS = "$stylesDir//;$prevTexInputs;"

Push-Location $texDir
try {
  for ($pass = 1; $pass -le 2; $pass++) {
    Write-Host "[Pass $pass/2] Compiling $texName..."
    & pdflatex -interaction=nonstopmode -halt-on-error $texName | Out-Null
    if ($LASTEXITCODE -ne 0) {
      Write-Host "pdfLaTeX failed on pass $pass. Showing tail of $baseName.log:" -ForegroundColor Red
      if (Test-Path "$baseName.log") {
        Get-Content "$baseName.log" -Tail 35
      }
      exit $LASTEXITCODE
    }
  }

  if ($Clean) {
    $auxExts = @('.aux','.log','.out','.toc','.fls','.fdb_latexmk','.synctex.gz')
    foreach ($ext in $auxExts) {
      $p = Join-Path $texDir ($baseName + $ext)
      if (Test-Path $p) { Remove-Item $p -Force }
    }
  }

  $pdfPath = Join-Path $texDir ($baseName + '.pdf')
  Write-Host "Built successfully: $pdfPath" -ForegroundColor Green
}
finally {
  Pop-Location
  $env:TEXINPUTS = $prevTexInputs
}
