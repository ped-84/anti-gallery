#!/usr/bin/env bash
# ========================================================
# Anti-Gallery (آرت‌گشت) Mirror Sync Pull Script
# Runs on MIRROR (Iran VPS - artgasht.ir) via systemd timer every 5 minutes.
# Pulls data (galleries.json + uploads/) AND release (VERSION + artgasht.tar.gz)
# from PRIMARY (Frankfurt VPS) over read-only rrsync SSH.
# No Docker Hub or npm access is ever required on the mirror.
# ========================================================

set -uo pipefail

APP_DIR="${APP_DIR:-/opt/artgasht}"
DATA_DIR="${DATA_DIR:-${APP_DIR}/data}"
RELEASE_DIR="${RELEASE_DIR:-${APP_DIR}/release}"
LOG_FILE="${LOG_FILE:-/var/log/artgasht-sync.log}"
ENV_FILE="${APP_DIR}/.env"

# Load environment configuration if available
if [ -f "$ENV_FILE" ]; then
    # shellcheck disable=SC1090
    source "$ENV_FILE" 2>/dev/null || true
fi

# .env sets DATA_DIR=/app/data for inside the Docker container; host scripts must use APP_DIR/data
if [ "$DATA_DIR" = "/app/data" ]; then
    DATA_DIR="${APP_DIR}/data"
fi

PRIMARY_HOST="${PRIMARY_HOST:-}"
PRIMARY_USER="${PRIMARY_USER:-deploy}"
PRIMARY_PORT="${PRIMARY_PORT:-22}"
PRIMARY_KEY="${PRIMARY_KEY:-/home/deploy/.ssh/id_ed25519}"
PRIMARY_KNOWN_HOSTS="${PRIMARY_KNOWN_HOSTS:-/home/deploy/.ssh/known_hosts}"
PRIMARY_DATA_PATH="${PRIMARY_DATA_PATH:-data}"
PRIMARY_RELEASE_PATH="${PRIMARY_RELEASE_PATH:-release}"

mkdir -p "$DATA_DIR/uploads" "$RELEASE_DIR"
if ! touch "$LOG_FILE" 2>/dev/null; then
    LOG_FILE="${DATA_DIR}/sync.log"
    touch "$LOG_FILE"
fi

log() {
    echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] $1" >> "$LOG_FILE"
}

# Prevent overlapping runs when a release tar download takes longer than 5 minutes
BASE_FILE="${DATA_DIR}/galleries.standalone-base.json"
LOCK_FILE="${DATA_DIR}/.sync.lock"
exec 9>"$LOCK_FILE"
if ! flock -n 9; then
    log "Another sync-pull instance is already running. Skipping."
    exit 0
fi

# 1. Check if STANDALONE flag exists (Mirror operating autonomously during shutdown)
if [ -f "${DATA_DIR}/STANDALONE" ]; then
    log "STANDALONE mode active. Skipping data and release sync."
    exit 0
fi

if [ -z "$PRIMARY_HOST" ] || [ "$PRIMARY_HOST" = "YOUR_FRANKFURT_IP" ]; then
    log "Error: PRIMARY_HOST is not configured in ${ENV_FILE}. Skipping sync."
    exit 1
fi

if [ ! -f "$PRIMARY_KEY" ]; then
    log "Error: SSH key not found at ${PRIMARY_KEY}."
    exit 1
fi

if [ ! -f "$PRIMARY_KNOWN_HOSTS" ]; then
    log "Error: known_hosts not found at ${PRIMARY_KNOWN_HOSTS}. Pin Frankfurt host key first."
    exit 1
fi

# Strict host-key pinned SSH command (no DNS, no StrictHostKeyChecking=no)
SSH_CMD="ssh -p ${PRIMARY_PORT} -i ${PRIMARY_KEY} -o IdentitiesOnly=yes -o ConnectTimeout=10 -o ServerAliveInterval=15 -o ServerAliveCountMax=4 -o StrictHostKeyChecking=yes -o UserKnownHostsFile=${PRIMARY_KNOWN_HOSTS}"

# 2. Sync Data (galleries.json + uploads/)
if rsync -avz --timeout=20 -e "$SSH_CMD" "${PRIMARY_USER}@${PRIMARY_HOST}:${PRIMARY_DATA_PATH}/galleries.json" "${DATA_DIR}/galleries.json.tmp" >>"$LOG_FILE" 2>&1; then
    if node -e "JSON.parse(require('fs').readFileSync('${DATA_DIR}/galleries.json.tmp'))" >/dev/null 2>&1; then
        # A mirror is a replica: take Frankfurt's file as is. Only while edits made in STANDALONE mode are
        # still pending (galleries.standalone-base.json exists) are local records kept, and then only the
        # ones with a strictly newer updatedAt. (Merging on every sync kept stale copies of 14 galleries.)
        if [ -f "$BASE_FILE" ] && [ -f "${DATA_DIR}/galleries.json" ] && [ -f "${APP_DIR}/scripts/merge-galleries.cjs" ]; then
            node "${APP_DIR}/scripts/merge-galleries.cjs" "${DATA_DIR}/galleries.json.tmp" "${DATA_DIR}/galleries.json" "${DATA_DIR}/galleries.json.merged" >>"$LOG_FILE" 2>&1 || true
            if [ -f "${DATA_DIR}/galleries.json.merged" ]; then
                mv "${DATA_DIR}/galleries.json.merged" "${DATA_DIR}/galleries.json"
                rm -f "${DATA_DIR}/galleries.json.tmp"
            else
                mv "${DATA_DIR}/galleries.json.tmp" "${DATA_DIR}/galleries.json"
            fi
        else
            mv "${DATA_DIR}/galleries.json.tmp" "${DATA_DIR}/galleries.json"
        fi
    else
        log "Warning: Downloaded galleries.json is invalid JSON. Discarding."
        rm -f "${DATA_DIR}/galleries.json.tmp"
        exit 0
    fi

    rsync -avz --timeout=45 -e "$SSH_CMD" "${PRIMARY_USER}@${PRIMARY_HOST}:${PRIMARY_DATA_PATH}/uploads/" "${DATA_DIR}/uploads/" >>"$LOG_FILE" 2>&1 || \
        log "Warning: uploads rsync returned non-zero; continuing."

    # Other files the mirror needs to look like Frankfurt (best effort; a miss keeps the local copy).
    for f in exhibitions_fa.json sync-report.json medium-cache.json; do
        if rsync -az --timeout=20 -e "$SSH_CMD" "${PRIMARY_USER}@${PRIMARY_HOST}:${PRIMARY_DATA_PATH}/${f}" "${DATA_DIR}/${f}.tmp" >>"$LOG_FILE" 2>&1 \
           && node -e "JSON.parse(require('fs').readFileSync('${DATA_DIR}/${f}.tmp'))" >/dev/null 2>&1; then
            mv -f "${DATA_DIR}/${f}.tmp" "${DATA_DIR}/${f}"
        else
            rm -f "${DATA_DIR}/${f}.tmp"
            log "Warning: ${f} not synced; keeping the local copy."
        fi
    done
    mkdir -p "${DATA_DIR}/image_cache"
    rsync -az --timeout=60 -e "$SSH_CMD" "${PRIMARY_USER}@${PRIMARY_HOST}:${PRIMARY_DATA_PATH}/image_cache/" "${DATA_DIR}/image_cache/" >>"$LOG_FILE" 2>&1 || \
        log "Warning: image_cache rsync returned non-zero; continuing."

    date -u +"%Y-%m-%dT%H:%M:%SZ" > "${DATA_DIR}/last-sync.txt"
    log "Data sync successful from primary (${PRIMARY_HOST})."
else
    rm -f "${DATA_DIR}/galleries.json.tmp"
    log "Notice: Primary unreachable (${PRIMARY_HOST}). Keeping existing local data and code intact."
    exit 0
fi

# 3. Sync Code Release (check release/VERSION, pull tar.gz if changed, load & health-check)
if ! rsync -avz --timeout=15 -e "$SSH_CMD" "${PRIMARY_USER}@${PRIMARY_HOST}:${PRIMARY_RELEASE_PATH}/VERSION" "${RELEASE_DIR}/VERSION.remote" >>"$LOG_FILE" 2>&1; then
    rm -f "${RELEASE_DIR}/VERSION.remote"
    log "Notice: release/VERSION not available on primary yet. Skipping code sync."
    exit 0
fi

REMOTE_VER=$(tr -d '\r' < "${RELEASE_DIR}/VERSION.remote" | sed 's/[[:space:]]*$//')
LOCAL_VER=""
if [ -f "${RELEASE_DIR}/VERSION" ]; then
    LOCAL_VER=$(tr -d '\r' < "${RELEASE_DIR}/VERSION" | sed 's/[[:space:]]*$//')
fi

if [ -z "$REMOTE_VER" ]; then
    rm -f "${RELEASE_DIR}/VERSION.remote"
    log "Warning: Primary release/VERSION is empty. Skipping code sync."
    exit 0
fi

if [ "$REMOTE_VER" = "$LOCAL_VER" ]; then
    rm -f "${RELEASE_DIR}/VERSION.remote"
    log "Release already up to date (${LOCAL_VER})."
    exit 0
fi

log "New release detected: '${REMOTE_VER}' (running: '${LOCAL_VER:-none}'). Downloading image tar..."
if ! rsync -avz --partial --timeout=180 -e "$SSH_CMD" "${PRIMARY_USER}@${PRIMARY_HOST}:${PRIMARY_RELEASE_PATH}/artgasht.tar.gz" "${RELEASE_DIR}/artgasht_new.tar.gz" >>"$LOG_FILE" 2>&1; then
    rm -f "${RELEASE_DIR}/artgasht_new.tar.gz" "${RELEASE_DIR}/VERSION.remote"
    log "Error: Failed to download release/artgasht.tar.gz from primary. Keeping current image."
    exit 1
fi

if ! gzip -t "${RELEASE_DIR}/artgasht_new.tar.gz" >>"$LOG_FILE" 2>&1; then
    rm -f "${RELEASE_DIR}/artgasht_new.tar.gz" "${RELEASE_DIR}/VERSION.remote"
    log "Error: Downloaded artgasht.tar.gz failed gzip integrity check. Discarding."
    exit 1
fi

# Preserve previous image for rollback
if docker image inspect artgasht:latest >/dev/null 2>&1; then
    docker tag artgasht:latest artgasht:previous >>"$LOG_FILE" 2>&1 || true
fi

if ! gunzip -c "${RELEASE_DIR}/artgasht_new.tar.gz" | docker load >>"$LOG_FILE" 2>&1; then
    rm -f "${RELEASE_DIR}/artgasht_new.tar.gz" "${RELEASE_DIR}/VERSION.remote"
    log "Error: docker load failed. Keeping current image."
    exit 1
fi
rm -f "${RELEASE_DIR}/artgasht_new.tar.gz"

if ! (cd "$APP_DIR" && docker compose up -d --force-recreate >>"$LOG_FILE" 2>&1); then
    log "Error: docker compose up failed. Attempting rollback..."
else
    ok=0
    for i in $(seq 1 24); do
        if curl -fsS -m 5 http://127.0.0.1:3000/health >/dev/null 2>&1; then
            ok=1
            break
        fi
        sleep 5
    done

    if [ "$ok" = "1" ]; then
        mv -f "${RELEASE_DIR}/VERSION.remote" "${RELEASE_DIR}/VERSION"
        date -u +"%Y-%m-%dT%H:%M:%SZ" > "${DATA_DIR}/last-sync.txt"
        docker image prune -f >/dev/null 2>&1 || true
        log "Release update succeeded (${REMOTE_VER})."
        exit 0
    fi
fi

log "Health check FAILED for release '${REMOTE_VER}'. Last container logs:"
docker logs --tail 40 artgasht-app >>"$LOG_FILE" 2>&1 || true
rm -f "${RELEASE_DIR}/VERSION.remote"

if docker image inspect artgasht:previous >/dev/null 2>&1; then
    log "Rolling back to artgasht:previous..."
    docker tag artgasht:previous artgasht:latest >>"$LOG_FILE" 2>&1 || true
    (cd "$APP_DIR" && docker compose up -d --force-recreate >>"$LOG_FILE" 2>&1) || true
    log "Rollback completed."
else
    log "Warning: No artgasht:previous image available for rollback."
fi
exit 1
