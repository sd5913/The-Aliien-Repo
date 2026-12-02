# 最近投票的保留规则

首页「最近」只显示已登录用户投过票的他人投票，点击卡片进入结果页。手动结束、到期结束和非公开投票仍按参与记录保留，已删除的投票不再显示。本人创建的投票可在个人中心查看。

「最近」按最近投票时间排序，每批 10 条。滚动到列表底部附近时自动追加下一批，切回窗口或网络恢复时刷新已加载的批次。广场仅展示公开且进行中的投票，使用同样的滚动加载方式。

`20261202124035_recent_participated_polls_only.sql` 更新 `recent_polls(p_page)`，从服务端认证会话读取账号，按投票记录查询并在分页前排除本人创建的投票。每批最多返回 11 条，前端用额外一条判断是否还有下一页。

相同投票时间按投票 ID 排序。广场的参与状态只查询当前页投票 ID。

`supabase/schema.sql` 包含更新后的函数。Cloudflare 部署前通过 `tools/check-backend-prerequisites.mjs` 检查反馈表和分页 RPC。连接旧版 RPC 时，前端会过滤本人创建的投票并保留后续分页入口。

`tools/browser/tests/recent-retention.spec.mjs` 验证结束后保留及结果页跳转，`recent-pagination.spec.mjs` 验证分批追加、已加载批次刷新和失败重试。`supabase/tests/recent_pagination.sql` 验证过滤本人创建的投票、分页边界、结束和非公开投票的保留、账号隔离及非法页码。可通过 `node tools/verify-account-sql.mjs` 执行 SQL 测试（需设置 `PGLITE_MODULE`）。
