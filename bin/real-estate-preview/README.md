# 房产本机预览

在仓库根目录执行。工具适用于 macOS，使用本机 Colima、JDK 27、MySQL 客户端、Redis 和项目已有的前端依赖。

```sh
bin/real-estate-preview/preview.py status
bin/real-estate-preview/preview.py start
```

`status` 核对已登记的发布包、MySQL 副本、文件目录、Redis 和两端的 API 代理。`start` 只补起缺失的服务，已停止的登记容器会按原数据卷启动。PC 在 [9528](http://127.0.0.1:9528)，H5 在 [5174](http://127.0.0.1:5174)，后端与缓存分别使用回环端口 18082、16381。

## 更新发布包

把通过验收的包放入 `data/backend-runtime/real-estate-releases/`。使用带内容摘要的原发布文件名，完成登记后再重启后端。

```sh
bin/real-estate-preview/preview.py use-jar "$release_jar"
bin/real-estate-preview/preview.py restart backend
bin/real-estate-preview/preview.py status
```

请先把 `release_jar` 设为该发布包的实际路径。`use-jar` 仅登记，下次启动后端时生效。可以单独重启 `pc`、`h5` 或 `redis`。Redis 使用独立的内存缓存，重启可能需要重新登录。H5 从 `mobile/dist/build/h5` 提供文件，产物缺失时可在 `mobile` 目录执行 `npm run build:h5`。

## 重新登记现成副本

运行目录是 `data/backend-runtime/real-estate-preview/`，权限为 `0700`。本机配置、进程指纹、受保护的 Redis 配置和日志都在此处。附件放在其 `data/storage/` 子目录，请连同业务文件留存。数据库使用已登记的 Docker 容器和命名卷。容器身份或 MySQL UUID 变更时会停止启动流程。

首次登记已有环境时需指定容器、数据卷和发布包。

```sh
bin/real-estate-preview/preview.py configure \
  --container tianshu-estate-upgrade-1129 --volume tianshu-estate-upgrade-1129 \
  --jar "$release_jar" --redis-secret-file "$existing_redis_secret" --adopt-current
```

`existing_redis_secret` 指向旧预览中只有本人可读的 Redis 密码文件。完成登记后使用持久目录内的私密配置。工具从仓库根目录的私密 `.env` 读取业务账号，核对登记的数据库身份和五个触发器。发布包的文件名、SHA-256 和包内最高迁移版本必须相符。

登记较新的发布包后，首次启动后端会在这份预览副本上运行 Flyway 到发布包指定版本，再核对实际版本。已升级的副本拒绝登记更低版本的包。Spring 的出站网络限于登记副本与预览 Redis。`restart` 会在发出终止信号前再次比对 PID、启动时刻、命令、工作目录和日志去向，端口冲突时会报出具体服务。
