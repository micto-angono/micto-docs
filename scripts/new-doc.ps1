<#
.SYNOPSIS
  Scaffold a new MICTO Angono LGU document inside docs/<Name>/ from a master template.
.EXAMPLE
  .\scripts\new-doc.ps1 -Template proposal -Name bpls-gateway-upgrade
  .\scripts\new-doc.ps1 -Template letter -Name isp-request
#>
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('letter','plan','research','doc','proposal','memo','brief','incident','minutes','tor')]
  [string]$Template,

  [Parameter(Mandatory = $true)]
  [string]$Name,

  [switch]$Force
)

$ErrorActionPreference = 'Stop'
$kitRoot = Split-Path -Parent $PSScriptRoot

$templateMap = @{
  letter   = '01-official-letter.tex'
  plan     = '02-ict-plan.tex'
  research = '03-research-assessment.tex'
  doc      = '04-technical-documentation.tex'
  proposal = '05-project-proposal.tex'
  memo     = '06-memorandum.tex'
  brief    = '07-executive-brief.tex'
  incident = '08-incident-report.tex'
  minutes  = '09-minutes-of-meeting.tex'
  tor      = '10-technical-specs-tor.tex'
}

$slug = ($Name -replace '[^a-zA-Z0-9_-]', '-').ToLower()
$src  = Join-Path $kitRoot (Join-Path 'templates' $templateMap[$Template])
$destDir  = Join-Path $kitRoot (Join-Path 'docs' $slug)
$destFile = Join-Path $destDir 'main.tex'

if ((Test-Path $destFile) -and (-not $Force)) {
  throw "Target already exists: $destFile (use -Force to overwrite)"
}

New-Item -ItemType Directory -Force -Path $destDir | Out-Null
Copy-Item -Path $src -Destination $destFile -Force

Write-Host "Created: $destFile" -ForegroundColor Green
Write-Host "Build with: .\scripts\build.ps1 -File docs\$slug\main.tex"
