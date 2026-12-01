# Arranca HarnessAcademico en modo desarrollo desde este repositorio (Windows).
# Electron toma el cerrojo de datos antes de iniciar su propio servidor Next.
# Las carpetas de datos se pasan como parámetros o con las variables
# LH_DATA_DIR, ESTUDIO_KB_DIR y KBOL_ALMACEN; sin ellas, la app usa sus valores por defecto.
# -Kbol (o ESTUDIO_KBOL_DIR) dice qué checkout de KBOL se usa; sin él, la copia que gestiona la app (\AppData\Local\HarnessAcademico\kbol).
param(
    [string]$Datos,
    [string]$Conocimiento,
    [string]$Almacen,
    [string]$Kbol
)

$ErrorActionPreference = 'Stop'
$app = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$node = (Get-Command node.exe -ErrorAction Stop).Source
$electron = Join-Path $app 'node_modules\electron\dist\electron.exe'
if (!(Test-Path -LiteralPath $electron -PathType Leaf)) {
    throw "Faltan las dependencias de desarrollo en $app (ejecuta npm ci)."
}

if ($Datos) { $env:LH_DATA_DIR = $Datos }
if ($Conocimiento) { $env:ESTUDIO_KB_DIR = $Conocimiento }
if ($Almacen) { $env:KBOL_ALMACEN = $Almacen }
if ($Kbol) {
    if (!(Test-Path -LiteralPath $Kbol -PathType Container)) { throw "No existe la carpeta de KBOL: $Kbol" }
    $env:ESTUDIO_KBOL_DIR = $Kbol
}
if (!$env:LH_DATA_DIR) { Write-Warning 'Sin LH_DATA_DIR: la app usará su carpeta de datos por defecto.' }
if (!(Test-Path -LiteralPath (Join-Path $app 'vendor\sttin\parakeet-cli.exe') -PathType Leaf)) {
    Write-Warning 'Sin el motor de dictado local: ejecuta "node scripts/stt-fetch.mjs" en la carpeta de la app (descarga unos 680 MB).'
}
$env:LH_DEV_NODE = $node
Push-Location -LiteralPath $app
try {
    $shell = Start-Process -FilePath $electron -ArgumentList "`"$app`" --lh-managed-dev" -WorkingDirectory $app -Wait -PassThru
    if ($shell.ExitCode) {
        throw "HarnessAcademico terminó con código $($shell.ExitCode). Consulta %APPDATA%\HarnessAcademico-dev\logs\main.log."
    }
} finally {
    Pop-Location
}
