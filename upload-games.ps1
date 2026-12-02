# nexus: upload the big games to Cloudflare R2
#
# needs rclone set up once with a remote (run: rclone config) - your R2 keys go there, never
# in this file. games end up at https://pub-e23e933511954d6b800894eb915b67c3.r2.dev/<game>/
#
# run from the nexus folder:
#   .\upload-games.ps1                        (all six big games)
#   .\upload-games.ps1 -Games mkwii,ttyd      (just some of them)
#   .\upload-games.ps1 -DryRun                (show what would upload, upload nothing)
#
# it only copies - nothing on your computer is deleted, and running it again only uploads
# files that changed.

param(
    [string] $Remote = "nexus",
    [string] $Bucket = "nexus",
    [string[]] $Games = @("mcsm", "mkwii", "hollowknight", "deltarune", "eaglercraft", "ttyd"),
    [switch] $DryRun
)

$ErrorActionPreference = "Stop"
$root = Join-Path $PSScriptRoot "pages\games"

$rclone = (Get-Command rclone -ErrorAction SilentlyContinue).Source
if (-not $rclone) {
    # just installed and the terminal hasn't picked it up yet - look where winget put it
    $rclone = Get-ChildItem -Path (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet") -Recurse -Filter rclone.exe -ErrorAction SilentlyContinue |
        Select-Object -First 1 -ExpandProperty FullName
}
if (-not $rclone) {
    Write-Error "rclone not found - install it with: winget install Rclone.Rclone"
}

$remotes = & $rclone listremotes
if ($remotes -notcontains "$($Remote):") {
    Write-Error "no rclone remote called '$Remote' yet - run: rclone config"
}

foreach ($game in $Games) {
    $source = Join-Path $root $game
    if (-not (Test-Path $source)) {
        Write-Warning "skipping $game - folder not found"
        continue
    }

    Write-Host ""
    Write-Host "=== uploading $game ===" -ForegroundColor Cyan

    $arguments = @(
        "copy", $source, "$($Remote):$Bucket/$game",
        "--transfers", "8",
        "--checkers", "16",
        "--progress",
        "--s3-no-check-bucket",
        # these are only used when developing a game, not for playing it
        "--exclude", "*.js.map",
        "--exclude", "*.teavmdbg"
    )

    if ($DryRun) {
        $arguments += "--dry-run"
    }

    & $rclone @arguments
    if ($LASTEXITCODE -ne 0) {
        Write-Error "upload of $game failed (rclone exit code $LASTEXITCODE)"
    }
}

Write-Host ""
Write-Host "done." -ForegroundColor Green
