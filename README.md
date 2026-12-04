# FC27 联赛中心

用于组织 FC27 UT 线上主客场双循环联赛的网站。账号、球队、赛程、赛果和榜单保存在 PostgreSQL 数据库中。

## 本地运行

需要 Node.js 20.19+ 或 22.12+、npm 和 PostgreSQL。先设置 `DATABASE_URL` 为可连接的 PostgreSQL 数据库 URL；未设置时服务会拒绝启动，不会静默使用本地数据库。

```bash
npm ci
export DATABASE_URL='postgresql://用户名:密码@127.0.0.1:5432/数据库名'
npm run dev
```

浏览器打开 `http://127.0.0.1:5173`。首次启动 API 时，会在终端打印管理员账号 `lzx` 的**一次性初始密码**。也可以在首次启动前设置 `ADMIN_INITIAL_PASSWORD` 指定初始密码；登录后建议在「账号设置」里立即修改。密码只会在首次创建管理员时打印，不会在后续启动时重置。

生产构建与启动：

```bash
npm run build
npm start
```

API 默认监听 `0.0.0.0` 并优先使用环境变量 `PORT`（Railway 自动注入）；未设置时使用 `10000`。开发时 Vite 的 `/api` 代理同样使用 `PORT`。可以用 `HOST` 覆盖监听地址。

## Railway 部署

1. 在 Railway 项目里新建 PostgreSQL 服务，然后把本仓库作为 Web 服务部署。
2. 在 **Web 服务**的 Variables 中添加 `DATABASE_URL`，用 Railway 的变量引用选择 PostgreSQL 服务的 `DATABASE_URL`（常见形式为 `${{Postgres.DATABASE_URL}}`，以实际服务名为准）。不要在仓库提交连接密码，也不要用数据库的公网 URL 连接同项目的 Web 服务。
3. Web 服务的 Build Command 使用 `npm run build`，Start Command 使用 `npm start`。`PORT` 由 Railway 注入，无需固定端口或另行配置 `DB_PATH`。Vite 已列为构建依赖，`npm ci --omit=dev` 安装后仍可构建。
4. 在 Web 服务的 Networking 中生成公开域名；首次部署在日志中查看 `lzx` 的一次性初始密码，登录后立即修改。为 PostgreSQL 服务开启备份。

服务器会在启动时创建所需的 PostgreSQL 表和索引。**现有 `data/league.sqlite` 不会自动迁移到 PostgreSQL**；如果数据库内已有需要保留的账号/赛季/赛果，先备份并单独迁移，再切换到新服务。

本地运行完整测试时，另设可创建 schema 的**非生产测试库**连接串：

```bash
TEST_DATABASE_URL='postgresql://用户名:密码@127.0.0.1:5432/测试数据库' npm test
```

不设置 `TEST_DATABASE_URL` 时只运行与数据库无关的测试，PostgreSQL 集成测试会跳过。

## 使用流程

1. 新用户提交注册申请，不能立即登录。管理员 `lzx` 登录后在「账号管理」审核申请；通过后新用户才可以登录，拒绝后可重新改为通过。
2. 所有联赛数据接口要求登录，未登录只能访问注册、登录和登录状态接口。管理员新建赛季，选择至少两名已通过审核的账号参加；`lzx` 可以同时作为参赛者，尚未排赛时可继续邀请。
3. 被邀请的账号（包括管理员 `lzx`）填写队伍名称及球员名单，报名成功后管理员生成随机双循环赛程。
4. 管理员逐场录入比分、进球（可填射手和助攻）、黄牌与红牌；系统更新积分榜、个人榜和停赛状态。

同名球员在不同球队分别保存、分别统计。每累计 3 黄停赛下一场，直接红牌或同场两黄停赛下一场。为保证停赛判定正确，赛果按照各球队赛程先后顺序录入；后续比赛已录入时不可修改此前赛果。未署名进球可选择「乌龙球 / 未署名」。
