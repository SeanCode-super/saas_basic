# V114 首个触发器创建失败后的恢复

本规程适用于 `V113` 已成功、`V114__estate_reporting_review_and_policy.sql` 以校验值 `-895776660` 失败的 MySQL 数据库。典型日志是创建 `re_visit_dept_on_create` 时出现 MySQL `1419`。业务账号只有库级权限、二进制日志已开、`log_bin_trust_function_creators=OFF` 时会出现这一组合。

工具有三个数据库入口。`TARGET` 是待恢复库。`BEFORE` 是 V113 的独立备份参照。`FAILED` 是故障现场备份的独立还原。程序用 MySQL 服务器 UUID 和库名识别三者。建议先对故障现场的另一份副本完整演练，再由负责人安排目标维护窗口。

## 留下两个可还原的参照

1. 暂停业务服务、定时任务、写入同步和其他有特权的写入连接。在维护窗口记录原来的实例只读、离线和复制状态。`rewind`、`migrate` 要求目标实例已处于 `read_only=ON` 或 `offline_mode=ON`。DBA 负责维护窗口，工具只检查这些开关。共享实例不适合全局停写时，在专用的恢复实例执行，并按现有切换流程切换连接。MySQL 的 `ALTER TABLE` 可隐式提交并释放原表锁，须保持写入隔离至验收结束。[MySQL 9.7 表锁说明](https://dev.mysql.com/doc/refman/9.7/en/lock-tables.html)
2. 用既有备份流程保存故障现场完整逻辑备份，包括 `flyway_schema_history`、表结构及触发器，记录文件 SHA-256 并实际还原到 `FAILED`。保留原始备份；新文件使用独立文件名。记录**业务运行账号**授权摘要，和备份的 SHA-256 一起放入受控的备份清单。恢复时始终读取这份原摘要。
3. 从 V114 之前的独立备份还原 `BEFORE`。有 V113 备份时可直接检查。当前项目已有 `data/backups/before-real-estate-V104-20261129-033520.sql.gz`，其 SHA-256 是 `321fa8c55b524008290fefdfa70919123ce7f3232f9e95b91bdaf50833cb96cb`。该备份是 V103。还原后使用下面的 `prepare-reference`，只将该备份副本推进到 V113。若重新回放 V104–V113 的时间戳或业务原值与故障现场不同，程序会指明第一张不一致的表并停下。请取更接近故障时刻的备份，或按可审计的 binlog 恢复出当时版本，再重新核对。
4. 备份内如果有 `USE` 或 `CREATE DATABASE`，先在**单独临时实例**还原。受控实例可继续使用原库名。确认 `BEFORE` 和 `FAILED` 的 DBA 配置只指向相应副本。制备 `BEFORE` 后，参照库保持只读。

## 使用随包的恢复命令

从仓库根目录生成包含最新恢复类的后端 JAR。命令直接运行独立 Java 入口，不启动 Web 服务。

```sh
bin/with-jdk mvn -f server/pom.xml -pl saas-basics-app -am -DskipTests package
```

通过本机凭据管理或维护终端注入下表变量。避免将密码写入命令行参数、JDBC URL、仓库或日志。JDBC URL 示意为 `jdbc:mysql://<主机>:<端口>/<库名>?sslMode=VERIFY_IDENTITY`。远程连接使用已配置的可信证书。

| 变量 | 内容 |
| --- | --- |
| `RE_V114_TARGET_URL`、`RE_V114_TARGET_USER`、`RE_V114_TARGET_PASSWORD` | 待恢复库的独立迁移 DBA。需能在当前 binlog 设置下创建触发器。使用长期有效的迁移身份，以保留触发器 `DEFINER`。 |
| `RE_V114_BEFORE_URL`、`RE_V114_BEFORE_USER`、`RE_V114_BEFORE_PASSWORD` | 原始参照。`prepare-reference` 时需要副本上的迁移权限，其他命令只查询。 |
| `RE_V114_FAILED_URL`、`RE_V114_FAILED_USER`、`RE_V114_FAILED_PASSWORD` | 故障备份参照。需要能读取原行、迁移历史、索引、字段及触发器定义的账号。 |
| `RE_V114_APP_USER`、`RE_V114_APP_HOST` | 应用原来的 MySQL 授权主体和来源范围，两者共同确定 `SHOW GRANTS` 的账号。 |
| `RE_V114_GRANTS_SHA256` | 保存在故障备份清单中的原权限摘要。 |

```sh
re_v114() {
  bin/with-jdk java -Dloader.main=com.saasbasics.platform.migration.RealEstateV114Recovery \
    -cp server/saas-basics-app/target/saas-basics-app-0.1.0-SNAPSHOT.jar \
    org.springframework.boot.loader.launch.PropertiesLauncher "$@"
}
```

在保留故障现场时执行 `re_v114 grants`，其结果是当前应用账号授权的 SHA-256。执行其他命令时，从保留的备份清单填入 `RE_V114_GRANTS_SHA256`。

| 命令 | 行为 |
| --- | --- |
| `re_v114 prepare-reference` | 仅在 `BEFORE` 是已成功 V103 的还原、`TARGET` 和 `FAILED` 均含指定 V114 失败记录时，将 `BEFORE` 用正常 Flyway 迁移至 V113。已提供 V113 参照时跳过此步。 |
| `re_v114 check` | 核对原历史、失败状态、DDL 断点、原业务值以及三列的逐行回算结果。可先交给第二位 DBA 复核。 |
| `re_v114 rewind` | 只移除 V114 增加的带看表两个索引和两个字段、订单表一个字段。再次核对原列和历史后，只删除该次 V114 的失败记录。中断可用同两份参照重新 `check`、`rewind`。 |
| `re_v114 migrate` | 只在已恢复、检查通过的 V113 调用标准 Flyway 执行 V114–V123，并执行 `validate`。使用独立 DBA 连接，应用账号授权保持原样。 |
| `re_v114 verify` | 执行 Flyway `validate`，核对 V114–V123 逐版成功、发布校验值、五个触发器的事件和时机，以及 V113 以前每一条原始安装凭据。V123 已完成时再次执行 `migrate` 会直接进入这项核验。 |

## 核对范围

程序将带看、订单、购房机会三张原表的 V113 字段按主键顺序逐行计算摘要，同时比较行数。每一列都参与核对，空值和空字符串分别编码，业务内容不会写入终端。带看和订单的原字段、索引定义也必须与参照一致。已成功的迁移历史与故障快照逐字段比对，包括执行时间和安装人。

带看部门必须等于同租户、同机会的 `dept_id`。带看取消时间只在原迁移能匹配到机会且状态为 `CANCELLED` 时等于原 `updated_at`。订单仅在已签约、随后取消时以 `updated_at` 回填。任何一个非空值、空值或历史记录不符，`rewind` 均不继续。重跑保留两个参照，可识别初始故障、带看残留已清除和两张原表均已清理的中间状态。

迁移后，工具再次核验带看、订单的所有原字段、机会的原业务字段及三个派生值。V121 回填 `origin_channel` 可能推进机会表的自动更新时间，因此仅在最终核对时排除机会表 `updated_at`。`verify` 成功后，由 DBA 在维护窗口内复核业务账号权限摘要和 Flyway 历史，按之前记录的状态恢复服务及写入。原备份和故障快照继续保留到业务方确认。

## 独立容器复验

```sh
bin/with-jdk mvn -f server/pom.xml -pl saas-basics-app -am -Dtest=RealEstateV114RecoveryTest -Dsurefire.failIfNoSpecifiedTests=false test
```

用例创建官方 `mysql:9.7.2` 的临时实例，DBA 建立历史 V103 基线，库级业务账号迁至 V113 后在 V114 复现 `1419`。样本包含正常关联和缺失来源机会的带看、已签和未签即取消的订单。演练覆盖原价、派生值、校验值、权限摘要被修改时的阻断，以及第一次 DDL 已提交后的继续恢复。签约和带看取消、带看归属通过实际写入验证；审计修改和删除均应返回 `SQLSTATE 45000`。测试报告在 `server/saas-basics-app/target/surefire-reports/com.saasbasics.platform.migration.RealEstateV114RecoveryTest.txt`，确认 `Skipped: 0` 表示已实际连接容器。
