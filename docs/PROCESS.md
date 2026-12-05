# Process

## Tools

- **Figma 和 Notion**用于界面原型、需求记录、任务分工和用户反馈整理。 [项目介绍与设计入口](../README.md#1-links-and-screenshots)
- **Git 和 GitHub**用于分支协作、PR 审查和追溯修改。**Node.js、Playwright 和 SQL 测试**分别用于检查模块逻辑、浏览器流程和数据库权限。 [测试与反馈](../README.md#11-testing-and-feedback)
- **AI 辅助工具**用于代码支持、设计探索、排错和文档起草。这轮使用 Codex 对照源码、迁移和测试整理文档，并用 Git 差异检查和链接校验复核改动。团队根据代码审查、测试和用户反馈决定采纳哪些建议。 [工具与 AI 使用说明](../README.md#13-credits-and-ai-usage)

## Kept

**保留投票提交按钮的底部位置。** 手机试用中，有用户难以找到提交按钮。调整后，选项和留言可以在页面内滚动，提交按钮留在底部，用户能直接完成确认。设备相关问题的复测状态继续记录在 [用户测试结果](../README.md#user-testing-results) 中。

需求分析、设计、开发、测试和验收以 [v1.6 校正版](BothPls%20PRD%20v1.6.md) 为基准。开始任务时先核对当前实现、待实现需求和验收边界。需求明确更新或指定新版 PRD 时，按新要求执行。 [PRD 版本索引](PRD.md)

## Rejected

**撤下「创建草稿跨设备已落地」的标记。** 旧 PRD 依据草稿键含账号 ID，将跨设备续写标为已完成。源码仍把草稿写入当前浏览器的 `localStorage`，账号 ID 用于在同一浏览器内区分账号。校正版将跨设备续写列为待实现的 `DRAFT-01`。 [Notion 原文快照](archive/PRD-v1.6-notion-original.md) · [草稿实现](../src/features/polls/utils/drafts.ts) · [v1.6 待实现需求](BothPls%20PRD%20v1.6.md#3-待实现需求与验收)

历史文档和 Notion 原文用于追溯。遇到不同口径时，以校正版记录的现状和目标为准。功能实现以代码和测试核对，线上交付以对应环境的部署与验收记录核对。
