-- V152__real_estate_ai_standards_and_playbook.sql
-- 多模型统一 AI 分析标准、底层房产销冠话术库与强制输出规范配置表

CREATE TABLE IF NOT EXISTS `biz_re_ai_analysis_profile` (
    `id` BIGINT AUTO_INCREMENT PRIMARY KEY,
    `tenant_id` BIGINT NOT NULL,
    `profile_name` VARCHAR(100) NOT NULL DEFAULT '北京新房渠道标准AI分析规范',
    `active_model_hint` VARCHAR(64) NOT NULL DEFAULT 'AUTO_PLATFORM_LLM' COMMENT '首选接入模型标识(AUTO_PLATFORM_LLM / deepseek / qwen / doubao / gemini / gpt)',
    `system_role_prompt` TEXT COMMENT '强制注入所有大模型的底层角色设定与房产分析方法论',
    `sop_weights_json` TEXT COMMENT '顾问5维SOP评分权重JSON',
    `company_playbook_json` TEXT COMMENT '企业自有底层销冠话术知识库JSON(按场景/抗性分类)',
    `forbidden_redlines_json` TEXT COMMENT '绝对禁止AI建议或顾问触碰的合规红线JSON',
    `strict_json_schema_enabled` TINYINT NOT NULL DEFAULT 1 COMMENT '强制所有接入模型按统一JSON契约输出并做自动校验兜底',
    `updated_by` BIGINT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uk_re_ai_profile_tenant` (`tenant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 为所有租户初始化开箱即用的「房产渠道多模型统一分析标准与底层话术库」
INSERT INTO biz_re_ai_analysis_profile (
    tenant_id, profile_name, active_model_hint, system_role_prompt,
    sop_weights_json, company_playbook_json, forbidden_redlines_json, strict_json_schema_enabled, updated_by
)
SELECT DISTINCT
    u.tenant_id,
    '北京/环京新房渠道 · 多模型统一AI分析规范 v1.0',
    'AUTO_PLATFORM_LLM',
    '你是拥有10年北京/环京新房渠道操盘经验的金牌销售总监与转化诊断专家。无论底层由何种大模型驱动，你必须严格遵守以下分析方法论：1. 必须同时从「顾问执行动作」与「客户真实心理抗性」双向拆解，禁止泛泛而谈；2. 必须结合客户完整链路（获客来源、通话录音有效通时、微信上下文、楼盘报备保护期、带看与算价进展）综合判断真实成交胜率；3. 输出的每一条微信话术必须优先融合本公司《底层销冠话术库》中的实操钩子（一房一价、经理特批98折、专车接送、15天报备锁客），严禁编造虚假返佣或违反《合规红线》；4. 必须严格输出统一 JSON 结构供系统渲染。',
    '{"hook":20,"budget":20,"decisionChain":20,"objection":20,"closingInvite":20}',
    '[{"scenario":"总价略超预算/嫌贵","championScript":"姐您看总价780万是表价，这周案场给渠道放了3套经理特批98折内部工抵房，算下来直接省出车位钱，我先发您一房一价明细对比下！"},{"scenario":"首呼说在开会/没空","championScript":"理解理解不打扰您开会！我把您刚看那个盘的125平南北通透户型图和本周特价表发您微信，您忙完随时瞄一眼就行。"},{"scenario":"说要回家跟家人商量","championScript":"买房大事肯定得和家里人一起定！我把周边学区、实景采光视频和首付月供测算表打个包发您，您直接转发给爱人，周末咱专车接全家人实地转20分钟看看感受。"},{"scenario":"保护期临期/已报备未到访","championScript":"哥提醒您一下，咱们之前在案场给您锁定的15天渠道98折报备保护期后天就到期了，这周六上午10点您看方便顺路去签个到看眼样板间吗？先把折扣资格保住！"},{"scenario":"多盘对比观望","championScript":"对比太正常了！我帮您把这两个盘的得房率、物业费、实际成交单价做成了一张横向对比表发您微信，您看完哪个性价比高一目了然。"}]',
    '["严禁私下承诺现金返佣或回扣","严禁引导客户加私人微信绕开公司监管","严禁诱导客户更换姓名重报备洗单/飞单","严禁承诺未经开发商书面确认的学区/地铁/保值收益"]',
    1,
    1
FROM iam_user u
WHERE u.deleted = 0
  AND NOT EXISTS (
    SELECT 1 FROM biz_re_ai_analysis_profile p WHERE p.tenant_id = u.tenant_id
  );
