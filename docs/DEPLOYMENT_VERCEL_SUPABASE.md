# BothPls Vercel 测试部署

Vercel 用于测试站与分支预览。项目的演示站在 [Cloudflare Pages](DEPLOYMENT_CLOUDFLARE_PAGES.md)。Vercel 构建静态 React + Vite SPA，数据、账号和存储由所配置的 Supabase 项目提供。数据库准备见 [后端权限与部署](BACKEND_PERMISSIONS.md)。

## 配置项目

在 Vercel 导入 GitHub 仓库 sd5913/The-Aliien-Repo，并核对当前部署对应的分支、提交和环境。已有项目可以直接在项目设置中核对以下配置。Git 集成下，测试分支可使用 Preview 部署。 [Vite 部署配置](https://vercel.com/docs/frameworks/frontend/vite) · [Vercel 环境](https://vercel.com/docs/deployments/environments)

| 项目设置 | 值 |
| --- | --- |
| Framework Preset | Vite |
| Root Directory | 仓库根目录 |
| Node.js | 22.x |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | `dist` |

在项目的 Environment Variables 中按需配置对应环境：

| 变量 | 值 |
| --- | --- |
| `VITE_SUPABASE_URL` | 目标项目的 API URL，例如 `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | 同一项目的 publishable key 或旧版 anon key |

Vite 在构建时把这些值写入浏览器代码。前端使用公开客户端密钥，高权限密钥留在受信任的服务端。改动环境变量后重新构建对应部署。仓库的 [vercel.json](../vercel.json) 将客户端路由回退到 `/index.html`。

本地复现时从仓库根目录运行 `npm ci`，按 [.env.example](../.env.example) 填写自己的 `.env`，再执行 `npm run build` 和 `npm run preview`。

## 登录回调

1. 在目标 Supabase 项目的 Authentication → URL Configuration 中，添加实际测试域名和预览域名的 `/auth` 回调。开发需要时加入 `http://localhost:5173/auth`。Site URL 使用该 Supabase 项目的主站点地址。测试预览时保留已有主站地址。 [Supabase 回调地址](https://supabase.com/docs/guides/auth/redirect-urls)
2. 邮箱登录和注册使用验证码。启用 Email provider，并确认登录和注册所用的邮件模板包含验证码，格式可参考 [邮箱验证码模板](../supabase/templates/email-code.html)。验证码有效期与限流以目标项目设置为准。仓库的 [config.toml](../supabase/config.toml) 用于本地开发。
3. GitHub、Google 和 Apple 在各自平台登记 Supabase provider 显示的 HTTPS 回调地址，通常是 `https://<project-ref>.supabase.co/auth/v1/callback`。Supabase 再将浏览器送回前端的 `/auth`。OAuth 密钥保存在对应的 Supabase provider 配置中。 [GitHub 登录](https://supabase.com/docs/guides/auth/social-sign-in/auth-github) · [Google 登录](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Apple 登录](https://supabase.com/docs/guides/auth/social-sign-in/auth-apple)

## 验证与排查

1. 打开预览首页，直接访问并刷新 `/create`、`/settings`、`/poll/<id>` 和 `/poll/<id>/results`，确认 SPA 路由正常。
2. 从受保护页面触发邮箱或第三方登录，确认返回原页面。授权取消后应能重试。
3. 使用两个测试账号创建、分享、投票和留言，确认投票与留言存入后端。发起者结束投票后，参与者仍可从「最近」查看结果。删除测试投票后确认记录退出列表。
4. 涉及反馈时，按 [反馈验收说明](Feedback.md#验证) 检查游客提交和私有附件读取权限。

| 现象 | 检查 |
| --- | --- |
| 首页空白或刷新子路由返回 404 | 确认输出目录为 `dist`、仓库配置包含 `vercel.json`，且构建产物中存在 `dist/index.html`。 |
| 构建成功但 Supabase 请求失败 | 核对部署环境、项目 API URL 和公开密钥，更新后重新部署。 |
| 登录后跳到主站或无法回到原页面 | 核对预览域名的 `/auth` 是否在允许列表，以及 `returnTo` 是否在回跳后保留。 |
| 投票或留言失败 | 检查是否已登录、是否有对应权限、投票是否结束，以及目标后端是否已应用相关迁移。 |
