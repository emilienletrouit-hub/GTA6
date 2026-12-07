# VICE HORIZON - serveur local sans dependance (PowerShell pur)
# Sert le dossier du jeu sur http://localhost:8000 et ouvre le navigateur.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '.')).Path
if ((Split-Path $root -Leaf) -ne 'game') { $root = Join-Path $root 'game' }
$port = 8000

function Try-Python {
    foreach ($cmd in @('python', 'py')) {
        if (Get-Command $cmd -ErrorAction SilentlyContinue) {
            Write-Host "Serveur Python demarre sur http://localhost:$port ..."
            Start-Process "http://localhost:$port/"
            Set-Location $root
            & $cmd -m http.server $port
            return $true
        }
    }
    return $false
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$port/")
$started = $false
try {
    $listener.Start()
    $started = $true
} catch {
    Write-Host "Ouverture du port refusee, essai avec Python..."
    if (-not (Try-Python)) {
        Write-Host ""
        Write-Host "Impossible de demarrer un serveur local."
        Write-Host "Solution : double-cliquez sur LANCE-MOI.html a la place (aucune installation requise)."
        Read-Host "Appuyez sur Entree pour fermer"
        exit 1
    }
    exit 0
}

if (-not $started) { exit 1 }

Write-Host "==============================================="
Write-Host "  VICE HORIZON - serveur local demarre"
Write-Host "  http://localhost:$port"
Write-Host "  Laissez cette fenetre ouverte pendant le jeu."
Write-Host "  Fermez-la (ou Ctrl+C) pour arreter."
Write-Host "==============================================="
Start-Process "http://localhost:$port/"

$types = @{
    '.html' = 'text/html; charset=utf-8'
    '.css'  = 'text/css; charset=utf-8'
    '.js'   = 'text/javascript; charset=utf-8'
    '.mjs'  = 'text/javascript; charset=utf-8'
    '.json' = 'application/json'
    '.png'  = 'image/png'
    '.jpg'  = 'image/jpeg'
    '.svg'  = 'image/svg+xml'
    '.ico'  = 'image/x-icon'
    '.glb'  = 'model/gltf-binary'
    '.gltf' = 'model/gltf+json'
    '.mp3'  = 'audio/mpeg'
    '.wav'  = 'audio/wav'
}

try {
    while ($listener.IsListening) {
        $ctx = $listener.GetContext()
        $path = $ctx.Request.Url.AbsolutePath
        if ($path -eq '/') { $path = '/index.html' }
        $file = [IO.Path]::GetFullPath((Join-Path $root ($path.TrimStart('/') -replace '/', '\')))
        if (-not $file.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $file -PathType Leaf)) {
            $ctx.Response.StatusCode = 404
            $msg = [Text.Encoding]::UTF8.GetBytes('404 - introuvable')
            $ctx.Response.OutputStream.Write($msg, 0, $msg.Length)
            $ctx.Response.Close()
            continue
        }
        $ext = [IO.Path]::GetExtension($file).ToLower()
        $bytes = [IO.File]::ReadAllBytes($file)
        $ctx.Response.ContentType = if ($types.ContainsKey($ext)) { $types[$ext] } else { 'application/octet-stream' }
        $ctx.Response.ContentLength64 = $bytes.Length
        $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
        $ctx.Response.Close()
    }
} finally {
    $listener.Stop()
}
