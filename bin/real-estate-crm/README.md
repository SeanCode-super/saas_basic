# 房产与 CRM 分租户启用

数据库升级到 V127 后，已安装的房地产应用仍保留原安装版本。客户公海的需求页签、平台岗位事项和客户动态按租户的房地产应用修订版 3 开通。存量客户端继续使用原有投海和认领接口，负责人同步和交易阶段校验在同一后端执行。

1. 用只读数据库连接运行下列查询，将该租户的结果保存到受控目录。最后一张表列出需要门店核对的记录 ID。实收按币种及款项类型列示，退款扣减原款项，佣金按已发金额列示。
2. 在平台租户应用管理中将目标租户的「房地产销售平台」升级至修订版 3。已有应用的升级接口是 `PUT /api/tenant/apps/extensions/real_estate/revision/3?tenantId=<租户ID>`，沿用平台的租户管理权限。
3. 在相同业务截点再次核对。安装版本应变为 3，客户数、有效需求数、待领数及各币种金额应与切换前一致。核对结果有歧义时，根据原记录和凭证确认归属。同名客户、共用号码和付款人称谓都不足以决定合并。

在仓库根目录启动 MySQL 客户端，在同一个连接内指定目标租户并执行脚本。

```sql
SET @tenant_id = 123;
SOURCE bin/real-estate-crm/reconcile.sql
```

V127 会将仅有一条需求的历史家庭联系人关联至该需求。已有多条需求的家庭需要按原始到访和授权记录辨认联系人。以下查询列出待核对的成员 ID，不输出姓名或联系方式。

```sql
SELECT m.id AS member_id, m.family_id, COUNT(o.id) AS possible_demands
FROM biz_re_family_member m
LEFT JOIN biz_re_opportunity o ON o.tenant_id=m.tenant_id AND o.family_id=m.family_id AND o.deleted=0
WHERE m.tenant_id=@tenant_id AND m.deleted=0 AND m.opportunity_id IS NULL
GROUP BY m.id,m.family_id
ORDER BY m.family_id,m.id;
```
