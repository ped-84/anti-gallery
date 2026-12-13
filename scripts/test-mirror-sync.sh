#!/usr/bin/env bash
# Offline test of the Iran mirror sync: scripts/sync-pull.sh, scripts/mirror-mode.sh, scripts/merge-galleries.cjs.
# rsync, ssh and systemctl are replaced by fakes, so nothing leaves this machine.
# Why it exists: the mirror kept stale copies of 14 galleries because every sync merged the local file over
# Frankfurt's and ties went to the local copy (22 Azar 1405).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

APP="$TMP/app"; DATA="$APP/data"; PRIMARY="$TMP/primary"; BIN="$TMP/bin"
mkdir -p "$APP/scripts" "$DATA/uploads" "$APP/release" "$PRIMARY/data/uploads" "$PRIMARY/data/image_cache" "$PRIMARY/release" "$BIN"
cp "$ROOT/scripts/sync-pull.sh" "$ROOT/scripts/mirror-mode.sh" "$ROOT/scripts/merge-galleries.cjs" "$APP/scripts/"
touch "$TMP/key" "$TMP/known_hosts"
echo "v1" > "$APP/release/VERSION"; echo "v1" > "$PRIMARY/release/VERSION"

# Fake rsync: the last two arguments are source and destination; "user@host:path" maps into $PRIMARY.
cat > "$BIN/rsync" <<'EOF'
#!/usr/bin/env bash
args=("$@"); src="${args[-2]}"; dst="${args[-1]}"
case "$src" in *:*) src="$FAKE_PRIMARY/${src#*:}";; esac
[ -e "$src" ] || exit 23
case "$src" in */) mkdir -p "$dst"; cp -a "$src." "$dst";; *) cp -a "$src" "$dst";; esac
EOF
printf '#!/usr/bin/env bash\necho "$@" >> "$FAKE_SYSTEMCTL_LOG"\n' > "$BIN/systemctl"
printf '#!/usr/bin/env bash\nexit 0\n' > "$BIN/ssh"
chmod +x "$BIN/rsync" "$BIN/systemctl" "$BIN/ssh"

export PATH="$BIN:$PATH" FAKE_PRIMARY="$PRIMARY" FAKE_SYSTEMCTL_LOG="$TMP/systemctl.log"
export APP_DIR="$APP" DATA_DIR="$DATA" LOG_FILE="$TMP/sync.log"
export PRIMARY_HOST=203.0.113.10 PRIMARY_KEY="$TMP/key" PRIMARY_KNOWN_HOSTS="$TMP/known_hosts"

fail() { echo "FAIL: $*"; echo "--- sync log ---"; cat "$LOG_FILE" 2>/dev/null || true; exit 1; }
name_of() { node -e "const l=JSON.parse(require('fs').readFileSync('$DATA/galleries.json','utf8'));const g=l.find(x=>x.id===$1);console.log(g?g.name:'MISSING')"; }
same_as_primary() { cmp -s "$DATA/galleries.json" "$PRIMARY/data/galleries.json"; }
sync() { bash "$APP/scripts/sync-pull.sh"; }
mode() { bash "$APP/scripts/mirror-mode.sh" "$@" >/dev/null; }

# Frankfurt: A changed (no updatedAt), B changed with updatedAt, C new, D untouched
cat > "$PRIMARY/data/galleries.json" <<'EOF'
[{"id":1,"name":"A-new"},{"id":2,"name":"B-new","updatedAt":"2026-12-12T00:00:00.000Z"},{"id":3,"name":"C"},{"id":4,"name":"D","updatedAt":"2026-12-01T00:00:00.000Z"}]
EOF
echo '[{"eventId":1}]' > "$PRIMARY/data/exhibitions_fa.json"
echo '{"source":"x"}'  > "$PRIMARY/data/sync-report.json"
echo 'poster'          > "$PRIMARY/data/image_cache/p1.jpg"
# Iran mirror: old copies; A and B were stamped "now" by the old merge, which used to beat Frankfurt
cat > "$DATA/galleries.json" <<'EOF'
[{"id":1,"name":"A-old","updatedAt":"2026-12-13T15:00:00.000Z"},{"id":2,"name":"B-old","updatedAt":"2026-12-13T15:00:00.000Z"},{"id":4,"name":"D","updatedAt":"2026-12-01T00:00:00.000Z"}]
EOF

# 1. Plain mirror: copy Frankfurt exactly, plus the other files
sync
same_as_primary || fail "mirror did not become identical to Frankfurt"
[ -f "$DATA/exhibitions_fa.json" ] && [ -f "$DATA/sync-report.json" ] && [ -f "$DATA/image_cache/p1.jpg" ] || fail "extra files not synced"

# 2. Standalone with no edits, then back: no leftover state, sync still replaces
mode standalone
[ -f "$DATA/STANDALONE" ] && [ -f "$DATA/galleries.standalone-base.json" ] || fail "standalone did not set flag and snapshot"
sync   # must skip
echo '[{"id":1,"name":"A-newer"},{"id":2,"name":"B-new","updatedAt":"2026-12-12T00:00:00.000Z"},{"id":3,"name":"C"},{"id":4,"name":"D","updatedAt":"2026-12-01T00:00:00.000Z"}]' > "$PRIMARY/data/galleries.json"
sync
[ "$(name_of 1)" = "A-new" ] || fail "sync ran during STANDALONE"
mode mirror
[ ! -f "$DATA/STANDALONE" ] && [ ! -f "$DATA/galleries.standalone-base.json" ] || fail "mirror left standalone state behind with no edits"
sync
same_as_primary || fail "after a clean standalone round the mirror is not identical to Frankfurt"

# 3. Standalone with a local edit: the edit survives while pending, everything else follows Frankfurt
mode standalone
node -e "const fs=require('fs');const p='$DATA/galleries.json';const l=JSON.parse(fs.readFileSync(p));l.find(x=>x.id===3).name='C-edited-in-Iran';l.find(x=>x.id===3).updatedAt='2026-12-14T10:00:00.000Z';fs.writeFileSync(p,JSON.stringify(l))"
mode mirror
[ -f "$DATA/galleries.standalone-base.json" ] || fail "pending local edit lost its snapshot"
echo '[{"id":1,"name":"A-third"},{"id":2,"name":"B-new","updatedAt":"2026-12-12T00:00:00.000Z"},{"id":3,"name":"C"},{"id":4,"name":"D","updatedAt":"2026-12-01T00:00:00.000Z"}]' > "$PRIMARY/data/galleries.json"
sync
[ "$(name_of 3)" = "C-edited-in-Iran" ] || fail "pending local edit was overwritten"
[ "$(name_of 1)" = "A-third" ] || fail "an unedited record did not follow Frankfurt while edits were pending"

# 4. Discard: edit dropped, copy saved, back to plain replica
mode mirror --discard
[ ! -f "$DATA/galleries.standalone-base.json" ] || fail "discard left the snapshot"
ls "$DATA"/backups/galleries_discarded_*.json >/dev/null 2>&1 || fail "discard did not save a copy"
sync
same_as_primary || fail "after discard the mirror is not identical to Frankfurt"

# 5. merge script: ties and missing updatedAt keep Frankfurt, strictly newer local wins, nothing is stamped
echo '[{"id":1,"name":"P"},{"id":2,"name":"P","updatedAt":"2026-12-10T00:00:00.000Z"}]' > "$TMP/p.json"
echo '[{"id":1,"name":"L","updatedAt":"2026-12-13T00:00:00.000Z"},{"id":2,"name":"L","updatedAt":"2026-12-10T00:00:00.000Z"},{"id":9,"name":"new"}]' > "$TMP/l.json"
node "$APP/scripts/merge-galleries.cjs" "$TMP/p.json" "$TMP/l.json" "$TMP/o.json" >/dev/null
node -e "const o=JSON.parse(require('fs').readFileSync('$TMP/o.json'));const n=i=>o.find(x=>x.id===i);
if(n(1).name!=='L')throw new Error('newer local record should win');
if(n(2).name!=='P')throw new Error('tie should keep Frankfurt');
if(!n(9))throw new Error('new local record lost');
if('updatedAt' in n(9))throw new Error('record was stamped')" || fail "merge-galleries.cjs rules"

echo "test-mirror-sync: all checks passed"
