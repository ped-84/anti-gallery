# ========================================================
# Anti-Gallery (آرت‌گشت) Fallback Multi-Target Deployment Script (PowerShell)
# Fallback deployment from laptop when GitHub / GitHub Actions is unreachable.
# Uses file-based transfer ('docker save -o' + scp + 'docker load -i') to avoid
# PowerShell 5.1 binary pipeline corruption, with 2-minute /health check & rollback.
#
# Usage:
#   .\scripts\deploy.ps1 -Target primary
#   .\scripts\deploy.ps1 -Target mirror
#   .\scripts\deploy.ps1 -Target mirror -SkipBuild   # International outage: ship cached local image
#   .\scripts\deploy.ps1 -Target all
# ========================================================

param (
    [Parameter(Mandatory=$false)]
    [ValidateSet("primary", "mirror", "all")]
    [string]$Target = "primary",

    [Parameter(Mandatory=$false)]
    [string]$ConfigFile = "deploy.config",

    [Parameter(Mandatory=$false)]
    [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"

Write-Host "`n🎨 [آرت‌گشت] آغاز استقرار دستی Fallback (Target: $Target, SkipBuild: $SkipBuild)..." -ForegroundColor Cyan

# 1. Read deploy.config
if (-not (Test-Path $ConfigFile)) {
    if (Test-Path "deploy.config.example") {
        Write-Host "⚠️  فایل $ConfigFile یافت نشد. در حال ساخت $ConfigFile بر اساس deploy.config.example..." -ForegroundColor Yellow
        Copy-Item "deploy.config.example" $ConfigFile
        Write-Host "لطفاً آدرس IP سرورها را در $ConfigFile وارد کرده و دوباره اجرا کنید." -ForegroundColor Yellow
        exit 1
    } else {
        Write-Error "فایل پیکربندی سرورها ($ConfigFile) یافت نشد!"
        exit 1
    }
}

$configJson = Get-Content $ConfigFile -Raw | ConvertFrom-Json

# Extract git sha & APP_VERSION for release/VERSION and /health
$gitSha = (git rev-parse HEAD 2>$null)
if (-not $gitSha) { $gitSha = "manual" }
$gitSha = $gitSha.Trim()

$headerContent = Get-Content "src/components/Header.tsx" -Raw
$appVersionMatch = [regex]::Match($headerContent, "APP_VERSION = '([^']+)'")
$appVersion = if ($appVersionMatch.Success) { $appVersionMatch.Groups[1].Value } else { "unknown" }

$createdVersionJson = $false
$tarFile = Join-Path $pwd "artgasht_temp.tar"

try {
    if ($SkipBuild) {
        Write-Host "⚡ [۱/۳] حالت -SkipBuild: استفاده از ایمیج کش‌شده‌ی محلی artgasht:latest (بدون نیاز به اینترنت بین‌الملل)..." -ForegroundColor Yellow
        docker image inspect artgasht:latest *> $null
        if ($LASTEXITCODE -ne 0) {
            Write-Error "ایمیج artgasht:latest روی داکر محلی یافت نشد. ابتدا یک بار در زمان دسترسی به اینترنت بیلد بگیرید."
            exit 1
        }
    } else {
        # 2. Typecheck
        Write-Host "🔍 [۱/۵] اعتبارسنجی بدون خطای TypeScript..." -ForegroundColor Yellow
        npm.cmd exec tsc -- --noEmit
        if ($LASTEXITCODE -ne 0) {
            Write-Error "خطای تایپ‌اسکریپت شناسایی شد! استقرار لغو گردید."
            exit 1
        }

        # 3. Vite Build
        Write-Host "📦 [۲/۵] بیلد دارایی‌های فرانت‌اند با Vite..." -ForegroundColor Yellow
        npm.cmd run build
        if ($LASTEXITCODE -ne 0) {
            Write-Error "خطای بیلد فرانت‌اند!"
            exit 1
        }

        # Stamp public/version.json so /health reports commitSha
        $builtAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
        $versionJsonPath = Join-Path $pwd "public\version.json"
        if (-not (Test-Path $versionJsonPath)) { $createdVersionJson = $true }
        "{`"sha`":`"$gitSha`",`"builtAt`":`"$builtAt`"}" | Set-Content -Path $versionJsonPath -Encoding UTF8

        # 4. Build Docker image locally
        Write-Host "🐳 [۳/۵] ساخت ایمیج مستقل داکر روی لپ‌تاپ..." -ForegroundColor Yellow
        docker build -t artgasht:latest .
        if ($LASTEXITCODE -ne 0) {
            if ($Target -eq "mirror") {
                Write-Host "`n💡 اگر اینترنت بین‌الملل قطع است و قبلاً ایمیج artgasht:latest را ساخته‌اید، با سوئیچ -SkipBuild اجرا کنید:" -ForegroundColor Yellow
                Write-Host "   .\scripts\deploy.ps1 -Target mirror -SkipBuild" -ForegroundColor Cyan
            }
            Write-Error "خطا در ساخت ایمیج داکر!"
            exit 1
        }
    }

    # 5. Export Docker image to local disk
    Write-Host "💾 ذخیره فایل ایمیج داکر روی دیسک محلی ($tarFile)..." -ForegroundColor Yellow
    docker save -o "$tarFile" artgasht:latest
    if ($LASTEXITCODE -ne 0) {
        Write-Error "خطا در ذخیره فایل ایمیج داکر!"
        exit 1
    }

    # Collect target servers
    $targetsToDeploy = @()
    if ($Target -eq "primary" -or $Target -eq "all") {
        if ($configJson.primary -and $configJson.primary.host -and $configJson.primary.host -ne "YOUR_FRANKFURT_IP") {
            $targetsToDeploy += @{ key = "primary"; cfg = $configJson.primary }
        }
    }
    if ($Target -eq "mirror" -or $Target -eq "all") {
        if ($configJson.mirror -and $configJson.mirror.host -and $configJson.mirror.host -ne "YOUR_IRAN_IP") {
            $targetsToDeploy += @{ key = "mirror"; cfg = $configJson.mirror }
        }
    }

    if ($targetsToDeploy.Count -eq 0) {
        Write-Error "هیچ سرور معتبری برای Target='$Target' در $ConfigFile تنظیم نشده است."
        exit 1
    }

    # 6. Deploy to each target
    Write-Host "🚀 ارسال و بارگذاری روی سرورهای مقصد..." -ForegroundColor Yellow

    foreach ($item in $targetsToDeploy) {
        $role = $item.key
        $server = $item.cfg
        $user = if ($server.user) { $server.user } else { "deploy" }
        $hostName = $server.host
        $dest = "${user}@${hostName}"
        $port = if ($server.port) { [string]$server.port } else { "22" }
        $remoteDir = if ($server.remoteDir) { $server.remoteDir } else { "/opt/artgasht" }

        $sshOpts = @("-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=8", "-o", "ConnectTimeout=15")
        if ($server.key) {
            $resolvedKey = $server.key -replace '^~', $HOME
            if (Test-Path $resolvedKey) {
                $sshOpts += @("-i", $resolvedKey, "-o", "IdentitiesOnly=yes")
            }
        }
        $sshArgs = @("-p", $port) + $sshOpts
        $scpArgs = @("-P", $port) + $sshOpts

        Write-Host "`n📡 انتقال به سرور $($server.name) ($dest)..." -ForegroundColor Cyan

        & ssh @sshArgs $dest "mkdir -p $remoteDir/data/uploads $remoteDir/scripts $remoteDir/release"
        if ($LASTEXITCODE -ne 0) { throw "SSH directory preparation failed on $dest" }

        Write-Host "  -> آپلود فایل ایمیج داکر (SCP)..." -ForegroundColor DarkGray
        & scp @scpArgs "$tarFile" "${dest}:$remoteDir/artgasht_new.tar"
        if ($LASTEXITCODE -ne 0) { throw "SCP image upload failed on $dest" }

        Write-Host "  -> همگام‌سازی فایل‌های پیکربندی و اسکریپت‌ها..." -ForegroundColor DarkGray
        & scp @scpArgs docker-compose.yml "${dest}:$remoteDir/docker-compose.yml"
        if ($LASTEXITCODE -ne 0) { throw "SCP docker-compose.yml failed on $dest" }
        if ($role -eq "primary") {
            & scp @scpArgs Caddyfile "${dest}:$remoteDir/Caddyfile"
        } else {
            & scp @scpArgs Caddyfile.iran.example "${dest}:$remoteDir/Caddyfile.iran.example"
        }
        & scp -r @scpArgs scripts/* "${dest}:$remoteDir/scripts/"
        if ($LASTEXITCODE -ne 0) { throw "SCP scripts failed on $dest" }

        & ssh @sshArgs $dest "chmod +x $remoteDir/scripts/*.sh $remoteDir/scripts/*.cjs 2>/dev/null || true"
        & ssh @sshArgs $dest "if [ ! -f $remoteDir/.env ]; then cp $remoteDir/.env.example $remoteDir/.env; fi"

        if ($role -eq "primary") {
            & ssh @sshArgs $dest "sudo cp $remoteDir/Caddyfile /etc/caddy/Caddyfile && sudo systemctl reload caddy 2>/dev/null || true"
            & ssh @sshArgs $dest "sudo cp $remoteDir/scripts/artgasht-scraper.* /etc/systemd/system/ 2>/dev/null && sudo systemctl daemon-reload && sudo systemctl enable --now artgasht-scraper.timer 2>/dev/null || true"
        }

        Write-Host "  -> بارگذاری ایمیج، تست سلامت ۲ دقیقه‌ای (/health) و رول‌بک خودکار در صورت خطا..." -ForegroundColor DarkGray
        $remoteSwitchScript = @'
set -euo pipefail
REMOTE_DIR="$1"
ROLE="$2"
RELEASE_SHA="$3"
shift 3 || true
RELEASE_APP_VERSION="${*:-unknown}"

cd "$REMOTE_DIR"

if docker image inspect artgasht:latest >/dev/null 2>&1; then
  docker tag artgasht:latest artgasht:previous
fi

docker load -i artgasht_new.tar
docker compose up -d --force-recreate

ok=0
for i in $(seq 1 24); do
  if curl -fsS -m 5 http://127.0.0.1:3000/health >/dev/null 2>&1; then
    ok=1
    break
  fi
  sleep 5
done

if [ "$ok" = "1" ]; then
  echo "Health check passed:"
  curl -sS -m 5 http://127.0.0.1:3000/health
  echo
  mkdir -p release
  if [ "$ROLE" = "primary" ]; then
    gzip -c artgasht_new.tar > release/artgasht.tar.gz.tmp
    mv -f release/artgasht.tar.gz.tmp release/artgasht.tar.gz
  fi
  rm -f artgasht_new.tar
  printf '%s %s\n' "$RELEASE_SHA" "$RELEASE_APP_VERSION" > release/VERSION.tmp
  mv -f release/VERSION.tmp release/VERSION
  docker image prune -f >/dev/null 2>&1 || true
  exit 0
fi

rm -f artgasht_new.tar
echo "Health check FAILED after 2 minutes. Last container logs:"
docker logs --tail 40 artgasht-app || true
if docker image inspect artgasht:previous >/dev/null 2>&1; then
  echo "Rolling back to artgasht:previous..."
  docker tag artgasht:previous artgasht:latest
  docker compose up -d --force-recreate
fi
exit 1
'@
        $remoteSwitchScriptUnix = ($remoteSwitchScript -replace "`r`n", "`n")
        $remoteSwitchScriptUnix | & ssh @sshArgs $dest "bash -s" -- "$remoteDir" "$role" "$gitSha" "$appVersion"
        if ($LASTEXITCODE -ne 0) {
            throw "Deployment and health check failed on $dest (rolled back to artgasht:previous if available)."
        }
    }
}
finally {
    if (Test-Path "$tarFile") {
        Write-Host "`n🧹 پاکسازی فایل موقت $tarFile روی لپ‌تاپ..." -ForegroundColor DarkGray
        Remove-Item -Force "$tarFile"
    }
    if ($createdVersionJson -and (Test-Path (Join-Path $pwd "public\version.json"))) {
        Remove-Item -Force (Join-Path $pwd "public\version.json")
    }
}

Write-Host "`n✅ استقرار با موفقیت انجام شد!" -ForegroundColor Green
