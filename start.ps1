[CmdletBinding()]
param(
    [string]$PythonExe,
    [ValidateRange(1, 65535)]
    [int]$Port = 8765,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$projectRoot = $PSScriptRoot
$appRoot = Join-Path $projectRoot "app"
$distMain = Join-Path $appRoot "dist\main.js"
$lockFile = Join-Path $appRoot "package-lock.json"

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
        $command = Get-Command $name -ErrorAction SilentlyContinue
        if ($command -and $command.Source) {
            $candidates.Add($command.Source)
        }
    }

    foreach ($candidate in $candidates | Select-Object -Unique) {
        if (Test-UsablePython -Candidate $candidate) {
            return $candidate
        }
    }

    throw "Python 3.10+ was not found. Pass -PythonExe or set IELTS_WORKBENCH_PYTHON. WindowsApps aliases are intentionally skipped."
}

function Test-AppBuildRequired {
    if (-not (Test-Path -LiteralPath $distMain -PathType Leaf)) {
        return $true
    }

    $builtAt = (Get-Item -LiteralPath $distMain).LastWriteTimeUtc
    $inputs = @(
        (Join-Path $appRoot "package.json"),
        $lockFile,
        (Join-Path $appRoot "tsconfig.json"),
        (Join-Path $appRoot "index.html"),
        (Join-Path $appRoot "styles.css")
    )
    $inputs += Get-ChildItem -LiteralPath (Join-Path $appRoot "src") -Filter "*.ts" -Recurse -File | Select-Object -ExpandProperty FullName

    foreach ($inputPath in $inputs) {
        if ((Test-Path -LiteralPath $inputPath -PathType Leaf) -and (Get-Item -LiteralPath $inputPath).LastWriteTimeUtc -gt $builtAt) {
            return $true
        }
    }
    return $false
}

if (-not (Test-Path -LiteralPath $lockFile -PathType Leaf)) {
    throw "app/package-lock.json is required for a reproducible frontend build."
}

if (Test-AppBuildRequired) {
    $npm = Get-Command npm -ErrorAction SilentlyContinue
    if (-not $npm) {
        throw "The frontend needs rebuilding, but npm was not found."
    }
    if (-not (Test-Path -LiteralPath (Join-Path $appRoot "node_modules") -PathType Container)) {
        & $npm.Source --prefix $appRoot ci
        if ($LASTEXITCODE -ne 0) {
            throw "npm ci failed."
        }
    }
    & $npm.Source --prefix $appRoot run build
    if ($LASTEXITCODE -ne 0) {
        throw "The TypeScript build failed."
    }
}

$python = Resolve-WorkbenchPython
$runtimeArgs = @("-m", "runtime", "serve", "--port", $Port.ToString())
if ($NoBrowser) {
    $runtimeArgs += "--no-browser"
}

Push-Location -LiteralPath $projectRoot
try {
    & $python @runtimeArgs
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
