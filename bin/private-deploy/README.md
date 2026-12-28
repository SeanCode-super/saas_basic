# 天枢双发行版部署指南（线上 SaaS 平台版 & 企业私有化部署版）

本仓库通过同一主干代码支持两种正式发行模式，由配置项 `saas-basics.deployment.mode` 控制，无需维护两套分叉代码。

## 一、两种版本对比

| 维度 | 线上平台版 (`SAAS`) | 企业私有化部署版 (`PRIVATE`) |
| --- | --- | --- |
| 配置值 | `SAAS_DEPLOYMENT_MODE=SAAS`（默认） | `SAAS_DEPLOYMENT_MODE=PRIVATE` |
| 门户与登录 | 支持多租户门户、试点码自助开户、多空间切换 | 锁定目标企业空间，自动隐藏「用试点码开通工作区」「切换企业空间」「平台入口」 |
| 权益与计费 | 云端订阅套餐、14 天试用、AI 额度与支付三账本 | 离线 Ed25519 非对称签名 License 文件（校验有效期、席位上限、模块白名单） |
| 断网/内网模式 | 默认公网云服务 | 支持 `SAAS_AIR_GAPPED=true` + 本地存储 + 可选内网 Ollama 推理服务 |
| 容器编排 | `docker-compose.prod.yml` | `docker-compose.prod.yml` + `docker-compose.private.yml` |

## 二、企业私有化部署快速启动

1. 准备环境变量文件 `.env.private`（切勿提交到 Git）：
   - `DB_ROOT_PASSWORD` / `DB_PASSWORD`
   - `SAAS_VAULT_MASTER_KEY`（至少 32 位随机强密钥）
   - `SAAS_CORS_ORIGIN`（企业内网访问域名，推荐启用 HTTPS 以支持移动端 AES-GCM 离线加密缓存）
   - `SAAS_PRIVATE_TENANT_CODE`（该企业专属租户编码）
   - `SAAS_LICENSE_ENFORCED=true`
   - `SAAS_LICENSE_HOST_DIR`（宿主机存放 `enterprise.lic` 的只读目录）
   - `SAAS_LICENSE_PUBLIC_KEY`（天枢发行侧 Ed25519 X.509 公钥）
2. 启动完整栈（含 MySQL、Redis、后端、PC Web、H5 移动端）：
   ```sh
   docker compose --env-file .env.private -f docker-compose.prod.yml -f docker-compose.private.yml up -d --build
   ```
3. 如需在内网同时启用本地大模型（Ollama）：
   ```sh
   docker compose --env-file .env.private -f docker-compose.prod.yml -f docker-compose.private.yml --profile local-ai up -d
   ```

## 三、备份、校验与灾难恢复演练

```sh
chmod +x bin/private-deploy/backup-restore.sh
DB_PASSWORD="<密码>" ./bin/private-deploy/backup-restore.sh backup ./backups/20261227
./bin/private-deploy/backup-restore.sh verify ./backups/20261227
DB_PASSWORD="<密码>" ./bin/private-deploy/backup-restore.sh restore ./backups/20261227
```

## 四、独立数据库防错配保护

对于标记为专属物理库的企业租户（`TenantDataSourceRegistry.markDedicatedRequired(tenantId)`），`DynamicRoutingDataSource` 在专属库未注册或断开时将立即抛出 `DEDICATED_DATASOURCE_UNAVAILABLE` 并阻断读写，严禁静默回退写入共享库。
