#!/usr/bin/env bash
# Skrip deploy sisi server untuk nuix (starnine.nuwaira.id), diadaptasi dari asset-inventaris.
# Direktori lama dipertahankan karena dipakai oleh forced command SSH dan PM2.
# Dipasang di /home/deploy/srv/nui.nuwaira.id/bin/remote-deploy.sh sebagai forced command
# di ~/.ssh/authorized_keys untuk key GitHub Actions:
#   command="/home/deploy/srv/nui.nuwaira.id/bin/remote-deploy.sh",restrict ssh-ed25519 AAAA... gha-nuix
# CI menjalankan:  ssh deploy@host "deploy <sha>" < release.tgz
# Perintah lain:   "status", "rollback"
#
# Layout:
#   $APP_ROOT/releases/<id>/   isi build/ + package.json + RELEASE
#   $APP_ROOT/current -> releases/<id>
#   $APP_ROOT/bin/             skrip ini (di luar releases/, artefak tak bisa menimpanya)
set -euo pipefail
umask 027

APP_ROOT=/home/deploy/srv/nui.nuwaira.id
PM2_NAME=nuix
PM2_BIN=/usr/bin/pm2
NODE_BIN=/usr/bin/node
PORT=3016
KEEP_RELEASES=5
MAX_ARTIFACT_BYTES=$((50 * 1024 * 1024))

log() { printf '[remote-deploy] %s\n' "$*" >&2; }
die() { log "ERROR: $*"; exit 1; }

cmd="${SSH_ORIGINAL_COMMAND:-${*:-}}"
cd "$APP_ROOT"
exec 9>"$APP_ROOT/.deploy.lock"
flock -n 9 || die "deploy lain sedang berjalan"

health() {
  for _ in $(seq 1 30); do
    curl -fsS -o /dev/null --max-time 2 "http://127.0.0.1:${PORT}/" && return 0
    sleep 1
  done
  log "health check gagal"
  return 1
}

start_or_restart() {
  if "$PM2_BIN" describe "$PM2_NAME" >/dev/null 2>&1; then
    "$PM2_BIN" restart "$PM2_NAME" >/dev/null
  else
    "$PM2_BIN" start "$APP_ROOT/ecosystem.config.cjs" >/dev/null
  fi
  "$PM2_BIN" save >/dev/null
}

switch_to() { ln -sfn "releases/$1" current.tmp && mv -Tf current.tmp current; }

case "$cmd" in
  "deploy "*)
    id="${cmd#deploy }"
    [[ "$id" =~ ^[0-9a-f]{7,40}$ ]] || die "release id tidak valid"
    rel="$(date +%Y%m%d%H%M%S)-${id:0:12}"
    tmp=$(mktemp -d "$APP_ROOT/.incoming.XXXXXX")
    trap 'rm -rf "$tmp"' EXIT
    head -c $((MAX_ARTIFACT_BYTES + 1)) > "$tmp/release.tgz"
    [ "$(stat -c %s "$tmp/release.tgz")" -le "$MAX_ARTIFACT_BYTES" ] || die "artefak terlalu besar"
    # tolak path absolut / '..' / symlink di arsip
    names=$(tar -tzf "$tmp/release.tgz") || die "arsip rusak"
    types=$(tar -tvzf "$tmp/release.tgz" | cut -c1) || die "arsip rusak"
    if grep -qE '(^/|(^|/)\.\.(/|$))' <<<"$names"; then die "arsip berisi path tidak aman"; fi
    if grep -qvE '^[-d]$' <<<"$types"; then die "arsip berisi link/file spesial"; fi
    mkdir -p "releases/$rel"
    tar -xzf "$tmp/release.tgz" -C "releases/$rel" --no-same-owner --no-same-permissions
    for f in index.js handler.js package.json RELEASE; do [ -f "releases/$rel/$f" ] || die "artefak tidak lengkap: $f"; done
    [ "$(cat "releases/$rel/RELEASE")" = "$id" ] || die "RELEASE di artefak tidak cocok dengan $id"
    "$NODE_BIN" --check "releases/$rel/index.js"

    prev=$(readlink current 2>/dev/null | sed 's#^releases/##' || true)
    switch_to "$rel"
    log "rilis $rel aktif (sebelumnya: ${prev:-tidak ada}), restart $PM2_NAME"
    start_or_restart
    if health; then
      log "deploy OK: $rel"
    else
      if [ -n "$prev" ] && [ -d "releases/$prev" ]; then
        log "ROLLBACK ke $prev"
        switch_to "$prev"; start_or_restart
        health && log "rollback OK" || log "rollback juga gagal health check!"
      fi
      "$PM2_BIN" logs "$PM2_NAME" --nostream --lines 30 >&2 || true
      exit 1
    fi
    # bersihkan rilis lama (yang aktif tidak pernah dihapus)
    ls -1t releases | tail -n +$((KEEP_RELEASES + 1)) | while read -r old; do
      [ "$old" != "$rel" ] && rm -rf "releases/$old"
    done
    ;;
  rollback)
    cur=$(readlink current | sed 's#^releases/##')
    prev=$(ls -1t releases | grep -vx "$cur" | head -1)
    [ -n "$prev" ] || die "tidak ada rilis sebelumnya"
    switch_to "$prev"; start_or_restart
    health && log "rollback ke $prev OK"
    ;;
  status)
    echo "current: $(readlink current 2>/dev/null || echo none)"
    curl -fsS -o /dev/null -w "http: %{http_code}\n" --max-time 2 "http://127.0.0.1:${PORT}/" || echo "http: tidak merespons"
    ls -1t releases
    ;;
  *)
    die "perintah tidak dikenal (pakai: deploy <sha> | rollback | status)"
    ;;
esac
