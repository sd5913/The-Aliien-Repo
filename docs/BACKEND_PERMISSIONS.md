# BothPls 后端权限与部署

本文记录仓库中的权限实现和待部署检查。现有 Supabase 项目的实际状态以已应用迁移与验收结果为准。前端构建只使用 publishable key 或旧版 anon key。

## 当前权限

| 操作 | 服务端边界 |
| --- | --- |
| 浏览投票 | 广场读取公开且进行中的投票。持有分享链接的游客可以通过 `get_poll_by_link` 查看投票。是否进入广场由公开开关控制。 |
| 创建与管理 | 创建、编辑、结束、删除由 `save_poll`、`close_poll`、`delete_poll` 校验正式账号与所有权。直接写 `polls`、`poll_options`、`votes` 的客户端权限保持关闭。 |
| 投票与留言 | `submit_ballot` 校验会话所属的正式账号、选项归属、单选、截止时间和发起者身份。发起者不能给自己的投票投票或留言。一账号一票，改票与可选留言在同一事务中保存。 |
| 留言可见性与管理 | 投票进行中，发起者可查看留言，参与者可通过 `own_comments` 回填自己的留言。结束后公开留言。留言作者可在进行中修改，结束或到期后仍可删除。发起者可删除自己投票下的留言，删除留言保留票数。 |
| 最近投票 | `recent_polls(p_page)` 从服务端会话取账号并在分页前排除本人发起的投票。它保留已结束和转为非公开的参与记录。 [最近投票规则](RecentPolls.md) |
| 反馈与附件 | 游客和账号只能通过授权字段提交 `user_feedback`。反馈截图存入私有 `feedback-screenshots` 桶，浏览器只获上传权限。团队通过有权限的后台查看。 [问题反馈](Feedback.md) |
| 投票图片 | `poll-images` 为公开图片桶。正式账号可上传至自己的 UUID 目录，限制 5 MB 及 JPG、PNG、WebP。客户端移除图片时清空表单引用，已上传的对象可能仍被其他投票引用。 |

投票管理以 `auth.uid()` 和数据库所有权为准。RLS 控制直接读取的行，RPC 负责账号、所有权和业务规则检查。涉及状态的投票写操作使用投票行锁，取得锁后按数据库时间检查截止时间。

## 部署顺序

1. 核对目标项目和 [迁移历史](../supabase/migrations)。现有数据库按版本应用缺失的仓库迁移。空库按同一迁移链初始化，当前完整结构可参照 [schema.sql](../supabase/schema.sql)。
2. 确认 Auth 邮件模板、provider 与站点回调已配置。托管项目的 Auth 设置按环境核对。 [Supabase 迁移部署](https://supabase.com/docs/guides/deployment/database-migrations) · [Supabase 回调地址](https://supabase.com/docs/guides/auth/redirect-urls)
3. 用目标项目的公开客户端配置检查反馈表和分页 RPC，再发布前端。Cloudflare 工作流会执行 [后端前置检查](../tools/check-backend-prerequisites.mjs)。它确认资源存在并拒绝匿名读取或执行，业务规则仍需用登录账号验收。 [Cloudflare 发布](DEPLOYMENT_CLOUDFLARE_PAGES.md) · [Vercel 测试部署](DEPLOYMENT_VERCEL_SUPABASE.md)

## 关键迁移

| 迁移 | 内容 |
| --- | --- |
| [投票权限](../supabase/migrations/20261118035831_enforce_poll_permissions.sql) | 所有权、RLS、管理 RPC 与直接写权限。 |
| [留言入库](../supabase/migrations/20261118040645_persist_poll_comments.sql) · [留言管理](../supabase/migrations/20261118045439_authorize_comment_management.sql) · [结束后锁定修改](../supabase/migrations/20261201072301_lock_comment_edits_after_poll_closes.sql) | 留言持久化、可见性、作者和发起者的管理权限。 |
| [投票图片](../supabase/migrations/20261118093709_secure_poll_images.sql) | 图片桶的账户目录和文件限制。 |
| [仅正式账号参与](../supabase/migrations/20261122105148_account_only_participation.sql) · [禁止自投](../supabase/migrations/20261122213000_prevent_poll_owner_voting.sql) · [选票校验](../supabase/migrations/20261124120000_validate_account_ballot_submission.sql) | 关闭旧软登录参与路径，校验选票与可选留言。 |
| [问题反馈](../supabase/migrations/20261126130816_user_feedback.sql) | 反馈表和私有截图桶。 |
| [最近投票分页](../supabase/migrations/20261126134717_recent_polls_pagination.sql) · [仅本人参与记录](../supabase/migrations/20261202124035_recent_participated_polls_only.sql) | 当前账号隔离、分页和本人发起投票过滤。 |

## 历史数据

早期软登录使用浏览器凭证。正式账号参与迁移撤销了旧凭证的授权能力，保留历史选票和留言，但新账号无法用旧匿名标识认领这些数据。早期投票仅在原作者字段精确匹配正式账号 UUID 时回填所有权。本地旧留言没有自动上传，未提交草稿仍保存在各自浏览器。

## 验证

- 将 `PGLITE_MODULE` 指向本地 `@electric-sql/pglite` 的 `dist/index.js`，再从仓库根目录运行 `node tools/verify-account-sql.mjs` 和 `node tools/verify-feedback-sql.mjs`。脚本使用嵌入式 PostgreSQL 检查权限、分页和反馈迁移。 [账号与分页测试](../tools/verify-account-sql.mjs) · [反馈测试](../tools/verify-feedback-sql.mjs)
- 运行 `node tools/check-backend-prerequisites.test.mjs`，用模拟响应验证发布前置检查。
- 在目标环境用两个测试账号核对创建、参与、改票、留言可见性、结束、回看与删除，另外验证游客反馈和私有附件访问。
