#!/usr/bin/env bash
set -euo pipefail

# 天枢企业私有化部署：数据库 + 文件附件一致性备份与灾难恢复脚本
# 用法：
#   ./bin/private-deploy/backup-restore.sh backup  [备份输出目录]
#   ./bin/private-deploy/backup-restore.sh verify  <备份目录>
#   ./bin/private-deploy/backup-restore.sh restore <备份目录>

CMD="${1:-}"
TARGET_DIR="${2:-./backups/tianshu-$(date -u +%Y%m%dT%H%M%SZ)}"
MYSQL_CONTAINER="${SAAS_MYSQL_CONTAINER:-saas-mysql}"
DB_NAME="${DB_NAME:-saas_basics}"
DB_USERNAME="${DB_USERNAME:-saas_app}"
STORAGE_VOLUME="${SAAS_STORAGE_VOLUME:-saas_basics_saas-storage-data}"

require_env_pw() {
  if [[ -z "${DB_PASSWORD:-}" ]]; then
    echo "[ERROR] 请先通过环境变量提供 DB_PASSWORD（严禁写入命令行参数）" >&2
    exit 1
  fi
}

checksum_cmd() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$@"
  else
    shasum -a 256 "$@"
  fi
}

case "$CMD" in
  backup)
    require_env_pw
    mkdir -p "$TARGET_DIR"
    echo "[1/3] 正在执行 MySQL 一致性快照导出 ($DB_NAME)..."
    docker exec -e MYSQL_PWD="$DB_PASSWORD" "$MYSQL_CONTAINER" \
      mysqldump --single-transaction --quick --routines --triggers --events \
      -u "$DB_USERNAME" "$DB_NAME" | gzip -9 > "$TARGET_DIR/db.sql.gz"

    echo "[2/3] 正在归档附件与录音存储卷 ($STORAGE_VOLUME)..."
    docker run --rm -v "$STORAGE_VOLUME":/data:ro -v "$(cd "$TARGET_DIR" && pwd)":/out alpine:3.20 \
      tar czf /out/storage.tar.gz -C /data .

    echo "[3/3] 正在生成 SHA-256 完整性校验清单..."
    (cd "$TARGET_DIR" && checksum_cmd db.sql.gz storage.tar.gz > SHA256SUMS)
    echo "[DONE] 备份完成：$TARGET_DIR"
    ;;

  verify)
    [[ -d "$TARGET_DIR" ]] || { echo "[ERROR] 备份目录不存在: $TARGET_DIR" >&2; exit 1; }
    (cd "$TARGET_DIR" && if command -v sha256sum >/dev/null 2>&1; then sha256sum -c SHA256SUMS; else shasum -a 256 -c SHA256SUMS; fi)
    gzip -t "$TARGET_DIR/db.sql.gz"
    tar tzf "$TARGET_DIR/storage.tar.gz" >/dev/null
    echo "[OK] 备份包完整性与归档结构验证通过：$TARGET_DIR"
    ;;

  restore)
    require_env_pw
    [[ -d "$TARGET_DIR" ]] || { echo "[ERROR] 备份目录不存在: $TARGET_DIR" >&2; exit 1; }
    echo "[1/3] 恢复前先核验备份包 SHA-256 校验和..."
    "$0" verify "$TARGET_DIR"

    echo "[2/3] 正在导入数据库快照到 $MYSQL_CONTAINER/$DB_NAME..."
    gzip -dc "$TARGET_DIR/db.sql.gz" | docker exec -i -e MYSQL_PWD="$DB_PASSWORD" "$MYSQL_CONTAINER" \
      mysql -u "$DB_USERNAME" "$DB_NAME"

    echo "[3/3] 正在恢复文件存储卷 ($STORAGE_VOLUME)..."
    docker run --rm -v "$STORAGE_VOLUME":/data -v "$(cd "$TARGET_DIR" && pwd)":/in alpine:3.20 \
      sh -c 'rm -rf /data/* && tar xzf /in/storage.tar.gz -C /data'

    echo "[DONE] 恢复完成，请重启后端容器并核对 /actuator/health/readiness 及关键账本记录。"
    ;;

  *)
    echo "用法: $0 {backup [dir] | verify <dir> | restore <dir>}" >&2
    exit 2
    ;;
esac
