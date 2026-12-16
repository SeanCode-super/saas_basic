# 天枢房产 SaaS 前端 UI 精修与微交互工艺规范

融合现代商业级产品界面审查清单（Impeccable / Taste 商业排版规范）与物理微交互原则（Emil Kowalski Motion Craft），针对本仓库 **Vue 3 + Element Plus + 5 套自研企业护眼主题 + Uni-app H5** 技术栈制定。

## 1. 排版、层级与信息密度（告别「AI 模板味」）
- **克制卡片嵌套**：严禁卡片内套卡片超过 2 层；用 1px 发丝分割线 (`var(--sb-border-subtle)`) 和留白分层，而非无休止加阴影和边框。
- **数字等宽对齐**：所有金额（GMV / 首付 / 月供 / 面积）、百分比、排序编号统一使用 `font-variant-numeric: tabular-nums;`。
- **精准中文文案与禁区**：
  - 房产业务按钮与跳转链接保持克制清爽，**禁止滥用 `→` 土味箭头或满屏 Emoji**；图标统一采用 `@lucide/vue` 1.5px 线性图标。
  - 长列表（提醒中心、客户档案、排行、订单）强制分页或定高滚动区，严禁页面右侧无限向下拉长破坏主画布比例。
- **色彩对比度硬约束**：正文与背景对比度 ≥ 6:1；核心主操作按钮遵守各主题令牌 (`--sb-primary-color` / `--sb-on-primary` / `--sb-cta-bg`)，不写死高饱和七彩渐变。

## 2. 微交互曲线与时长（Emil Kowalski 物理手感原则）
已在 [motion-craft.scss](file:///Users/shenzhidan/ideaProject/saas_basics/web/src/assets/styles/motion-craft.scss) 中全局注册令牌：
- **标准缓出曲线**：`--sb-ease-out: cubic-bezier(0.22, 1, 0.36, 1)`，用于卡片悬浮、Tab 切换、列表项入场（`160ms ~ 220ms`）。
- **轻快弹簧曲线**：`--sb-ease-spring: cubic-bezier(0.34, 1.4, 0.64, 1)`，仅用于微反馈徽章、图标按压回弹与 C 端焦点卡片。
- **触觉按压反馈**：交互按钮按下态施加 `transform: scale(0.985)`（`90ms`），提供物理按键的确认感。
- **B 端效率优先原则**：重数据表格、表单录入与筛选操作**不做延迟入场动画**；动效集中服务于 **C 端公开户型页**、**全屏经营大屏**、**AI 流式呼吸态**与**访客雷达脉冲**。
- **无障碍兜底**：全局支持 `@media (prefers-reduced-motion: reduce)` 自动降级为瞬时切换。

## 3. 交互画布与分享传播增强
- **户型互动讲盘画布**：基于 `konva` 在 `ReFloorPlanAnnotator.vue` 中提供动线画笔、采光箭头、圈重点、可拖拽卖点贴纸与 2x 高清 PNG 导出。
- **纯前端动态 GIF 卖点卡**：基于 `gifenc` 在 `ReSalesPosterDialog.vue` 中提供静态高清 PNG + 3 帧循环动态 GIF 双模式 1 秒导出（0 后端算力开销）。
- **数值平滑插值**：通过 [useSpringNumber.ts](file:///Users/shenzhidan/ideaProject/saas_basics/web/src/composables/useSpringNumber.ts) 为大屏 GMV、回款与 C 端价格/面积提供弹簧平滑过渡。

## 4. 浏览器视觉回归验收（Playwright）
- 每次核心 UI 迭代均执行 `npx playwright test e2e/real-estate-suite.spec.ts`，验证桌面端 (`1440×900`) 与移动端 (`390×844`) 零控制台错误、零 HTTP 5xx、零横向溢出，并留存自动化截图。
