[CmdletBinding()]
param(
    [Parameter(Mandatory = $true, Position = 0)]
    [ValidateSet("validate", "report", "attempts", "sync", "sources")]
    [string]$Command,

    [Parameter(Position = 1)]
    [string]$Subcommand,

    [switch]$Json,
    [ValidateRange(1, 1000)]
    [int]$Limit = 20,
    [ValidateSet("listening", "reading", "writing", "speaking")]
    [string]$Skill,
    [switch]$Refresh,
    [string]$PythonExe
)

$ErrorActionPreference = "Stop"
$projectRoot = $PSScriptRoot
$utf8NoBom = [System.Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = $utf8NoBom
$OutputEncoding = $utf8NoBom
$env:PYTHONUTF8 = "1"

function Test-UsablePython {
    param([Parameter(Mandatory)][string]$Candidate)

    if ($Candidate -match "WindowsApps") {
        return $false
    }

    try {
        $ok = & $Candidate -c "import sys; print('yes' if sys.version_info >= (3, 10) else 'no')" 2>$null
        return $LASTEXITCODE -eq 0 -and ($ok | Select-Object -Last 1) -eq "yes"
    }
    catch {
        return $false
    }
}

function Resolve-WorkbenchPython {
    $candidates = [System.Collections.Generic.List[string]]::new()

    if ($PythonExe) {
        $candidates.Add($PythonExe)
    }
    if ($env:IELTS_WORKBENCH_PYTHON) {
        $candidates.Add($env:IELTS_WORKBENCH_PYTHON)
    }
    if ($env:USERPROFILE) {
        $bundled = Join-Path $env:USERPROFILE ".cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"
        $candidates.Add($bundled)
    }

    foreach ($name in @("python", "python3")) {
        $candidateCommand = Get-Command $name -ErrorAction SilentlyContinue
        if ($candidateCommand -and $candidateCommand.Source) {
            $candidates.Add($candidateCommand.Source)
        }
    }

    foreach ($candidate in $candidates | Select-Object -Unique) {
        if (Test-UsablePython -Candidate $candidate) {
            return $candidate
        }
    }

    throw "Python 3.10+ was not found. Pass -PythonExe or set IELTS_WORKBENCH_PYTHON. WindowsApps aliases are intentionally skipped."
}

switch ($Command) {
    "validate" {
        if ($Subcommand) { throw "validate does not accept a subcommand." }
        $runtimeArgs = @("-m", "runtime", "validate")
        if ($Json) { $runtimeArgs += "--json" }
    }
    "report" {
        if ($Subcommand) { throw "report does not accept a subcommand." }
        $runtimeArgs = @("-m", "runtime", "report")
        if ($Json) { $runtimeArgs += "--json" }
    }
    "attempts" {
        if ($Subcommand -ne "list") { throw "attempts requires the 'list' subcommand." }
        $runtimeArgs = @("-m", "runtime", "attempts", "list", "--limit", $Limit.ToString())
        if ($Json) { $runtimeArgs += "--json" }
        if ($Skill) { $runtimeArgs += @("--skill", $Skill) }
    }
    "sync" {
        if ($Subcommand -ne "official-samples") { throw "sync requires the 'official-samples' subcommand." }
        $runtimeArgs = @("-m", "runtime", "sync", "official-samples")
        if ($Refresh) { $runtimeArgs += "--refresh" }
    }
    "sources" {
        if ($Subcommand -ne "status") { throw "sources requires the 'status' subcommand." }
        $runtimeArgs = @("-m", "runtime", "sources", "status")
        if ($Json) { $runtimeArgs += "--json" }
    }
}

# The cloud-aware reader preserves the same command arguments.  Keep the exact
# legacy local command path when neither cloud setting exists; partial or
# failing configuration is handled by the wrapper with a sanitized fallback.
$hasCloudUrl = -not [string]::IsNullOrWhiteSpace($env:IELTS_CLOUD_URL)
$hasCloudReadToken = -not [string]::IsNullOrWhiteSpace($env:IELTS_CLOUD_READ_TOKEN)
$cloudReadRequested = ($Command -in @("report", "attempts")) -and ($hasCloudUrl -or $hasCloudReadToken)
if ($cloudReadRequested) {
    $runtimeArgs[1] = "runtime.cloud_context"
}

$python = Resolve-WorkbenchPython
Push-Location -LiteralPath $projectRoot
try {
    & $python @runtimeArgs
    $runtimeExitCode = $LASTEXITCODE
}
finally {
    Pop-Location
}
exit $runtimeExitCode
