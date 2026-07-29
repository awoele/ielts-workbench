# 搜索式外刊云端工作台设计

## 目标

把 `D:\Documents\随便\output` 中已经完成的外刊阅读器完整迁入 IELTS Workbench，并新增一个完全运行在网站端的工作流：用户搜索感兴趣的英文文章，选择结果，网站用 Gemini 生成与旧项目同一版式的双语学习外刊。

这一版不提供粘贴正文、输入 URL 或上传文件。唯一的新建入口是搜索结果中的“生成外刊”。部署后，搜索、抓取、生成、保存和阅读均由云端完成，不依赖本地电脑。

## 已确认的产品决策

- 资料库新增“外刊”视图，入口路由为 `/library/editorial`；阅读器使用 `/editorial/:slug`，但不占一级导航。
- 保留旧项目全部成品：3 篇文章、6 份桌面/手机 HTML、11 张图片和 10 份 PDF。
- 旧页面的桌面与手机排版不是灵感参考，而是视觉回归基准。
- 新外刊通过“搜索 → 选择 → 生成”创建，不出现粘贴框、URL 输入框或上传入口。
- 搜索结果来自服务端搜索 API；外刊生成使用现有服务端 `GEMINI_API_KEY`。
- 浏览器永远拿不到 Gemini 或 Google Cloud 凭据。
- 新生成内容是面向私人学习的双语改写与语言分析，不保存或发布来源文章全文镜像。

## 为什么搜索层不用 Gemini Google Search Grounding

Gemini Interactions API 的 `google_search` 工具能够返回带引用的联网答案，但 Google 的 Grounding 条款不允许把这些结果中的 Links 收集起来，作为随后 crawling 或 scraping 的目标。把 Grounding 引用做成“生成外刊”按钮会直接落入该限制。

因此采用两层 Google 官方能力：

1. **Google Agent Search（原 Vertex AI Search）**负责站内文章搜索，返回标题、链接和摘要。
2. **Gemini 3.6 Flash + URL Context**只处理用户从 Agent Search 结果中明确选择的公开 URL，并输出结构化学习外刊。

Agent Search 使用 Google Cloud OAuth，不复用 Gemini API key。Gemini API key 与 Google Cloud 服务账号都只保存在 Sites 服务端 Secret 中。

参考：

- [Gemini Google Search](https://ai.google.dev/gemini-api/docs/google-search)
- [Gemini URL Context](https://ai.google.dev/gemini-api/docs/url-context)
- [Gemini API Additional Terms](https://ai.google.dev/gemini-api/terms)
- [Agent Search website data](https://docs.cloud.google.com/generative-ai-app-builder/docs/create-datastore-ingest)
- [Agent Search REST search](https://docs.cloud.google.com/generative-ai-app-builder/docs/reference/rest/v1/projects.locations.dataStores.servingConfigs/search)

## 用户体验

### 外刊首页

`/library/editorial` 使用一个页面完成搜索和外刊资料库浏览：

- 页面顶部只有标题和一条宽搜索框，支持中文或英文主题词。
- 默认状态在搜索框下方显示“我的外刊”，包含 3 篇迁入旧作和之后生成的文章。
- 提交搜索后，结果列表替换资料库主体；顶部保留返回“我的外刊”的轻量文字入口。
- 每条结果只展示媒体、标题、最多两行摘要，以及“阅读原文”和“生成外刊”两个动作。
- 不使用厚重卡片、彩色标签、解释性小字或弹窗教程。
- 同一来源 URL 已有成品时，按钮直接变为“打开外刊”，不重复产生费用。
- 正在生成时，结果行显示简洁状态；刷新页面后仍能继续查看进度。

### 阅读页

阅读路由为 `/editorial/:slug`。阅读器保留 IELTS Workbench 的登录与返回入口，但正文使用旧项目的完整阅读画布，不受普通页面窄内容栏限制。

视觉基准固定为：

- 页面底色 `#f8f8f6`，阅读卡 `#ffffff`，正文 `#070707`，强调色 `#e94f43`。
- 最大阅读宽度 1180px。
- 英文使用 Charis SIL/Cambria/Georgia 体系；中文使用 Noto Serif SC；界面文字使用 Noto Sans/Noto Sans SC。
- 桌面端英文和中文左右对齐排列。
- 手机端英文在上、中文在下，按旧手机长页的节奏连续阅读。
- 保留 section jump bar、编号条目、`Language` 与 `Writing` 学习笔记、Reading Toolkit、Article Map 和 Expression Bank。
- 旧文章原有图片位置、比例和双语说明保持不变。
- 新生成外刊在本里程碑不复制第三方媒体图片；内容模型保留可选媒体位，但仅旧作或明确可用的自有/授权资源显示图片。

实现使用一套响应式语义结构，不为新文章生成两份 HTML；但必须在 1440px 桌面和 430px 手机宽度与旧 6 个页面逐一做截图对照。

## 搜索范围

创建一个 Google Agent Search Basic Website Search 数据源，使用版本化 URL-pattern 清单维护 30–50 个高质量、公开可访问的英文长文来源。初始清单包含旧项目来源，并覆盖文化、科技、社会、心理、环境、摄影和生活方式。

纳入标准：

- 英文编辑文章或长文；
- 无登录、无付费墙；
- 有明确标题、媒体与正文；
- 排除论坛、社交媒体、视频页、聚合搬运站和纯商品页；
- 优先选择 Aperture、Aeon、The Conversation、Smithsonian、BBC Future、Yale E360、Noema、Nautilus、Perfect Daily Grind 等公开编辑来源。

搜索每次返回最多 10 条。搜索源清单存为仓库配置和云端数据源配置，不提供普通用户管理界面。后续扩充来源只需更新清单并同步数据源，不改阅读器。

## 云端数据流

```mermaid
flowchart LR
    Q["搜索关键词"] --> S["Agent Search"]
    S --> R["标题、链接、摘要"]
    R --> C["用户选择文章"]
    C --> J["D1 生成任务"]
    J --> G["Gemini 3.6 Flash + URL Context"]
    G --> V["Schema 与来源校验"]
    V --> D["D1 外刊正文"]
    D --> P["桌面/手机响应式阅读器"]
    L["旧项目一次性迁移"] --> D
    L --> B["私有 Google Cloud Storage"]
    B --> P
```

### 搜索

Worker 使用服务账号 OAuth 调用 Agent Search：

```http
POST /api/v1/editorial/search
```

请求只包含 `query`。服务端限定 2–120 个字符、每次 10 条、结果语言为英文。响应返回站内 `result_id`、标题、媒体、摘要和原文链接。

搜索结果在 D1 中按会话临时保存 30 分钟。生成接口只接受 `result_id`，不接受浏览器提交的任意 URL，以保证结果归属、去重和费用控制。

### 生成

```http
POST /api/v1/editorial/generations
GET  /api/v1/editorial/generations
GET  /api/v1/editorial/generations/:job_id
DELETE /api/v1/editorial/generations/:job_id
```

创建任务时，Worker 校验会话、临时搜索结果和 canonical URL，然后启动 Gemini Interactions API 后台任务：

- 模型：`gemini-3.6-flash`；
- 工具：`url_context`；
- 输出：`application/json` + 固定 JSON Schema；
- 输入：搜索结果 URL、当前 IELTS 学习基线，以及外刊改写与学习模块要求；
- 后台执行：`background: true`，避免长文章生成被普通 HTTP 超时中断。
- REST 行为固定使用 `Api-Revision: 2026-05-20`。

后台 Interaction 必须暂时启用存储才能轮询。它使用外刊专用 provider 函数；现有批改和词汇摘录的 `store: false` 行为保持不变。Worker 只在 D1 保存不透明任务 ID；任务完成并成功落库后立即调用 Gemini delete 删除 Interaction。公开文章仍须遵守 Gemini 工具本身的处理条款。

客户端每 3–5 秒轮询一次站内任务端点。完成后返回文章 slug 并打开阅读页；失败时保留稳定错误状态，不保存半成品。

生成任务列表端点只返回当前登录会话的活动任务。页面刷新后可恢复同一会话的生成进度；其他设备或新的登录会话只会在任务完成后通过“我的外刊”看到成品，不引入多人账号系统。

### 生成结果结构

Gemini 输出必须经过 Zod 二次校验，并包含：

- 来源标题、媒体、作者、日期、canonical URL 和引用；
- 4–6 个阅读章节；
- 每个条目的英文学习改写与中文对应表达；
- 每个条目的 `Language` 和 `Writing` 注释；
- Reading Toolkit；
- Article Map；
- Expression Bank；
- 适配的 IELTS 阅读等级与生成时间。

英文正文是忠实的段落级学习改写，不复现来源全文。短引用必须明确标注；无法确认的作者、日期或事实使用空值，不允许猜测。

## 数据模型

D1 新增五组数据：

1. `editorial_articles`：slug、来源元数据、状态、canonical URL 哈希、创建时间。
2. `editorial_documents`：经过验证的完整结构化 JSON 与 schema version。
3. `editorial_search_results`：会话所有者、临时结果、过期时间。
4. `editorial_generations`：任务状态、Gemini Interaction ID、错误码和最终 article ID。
5. `editorial_assets`：文章、浏览器可见 asset ID、私有 object key、用途、MIME、字节数和 SHA-256。

列表查询只读元数据；阅读详情再读取正文 JSON。canonical URL 哈希设置唯一约束，避免同一来源重复生成。

旧项目通过一次性导入脚本从 `D:\Documents\随便\output` 解析并写入生产 D1。原始外刊正文不进入公开 Git 产物；脚本、结构定义、校验器和资源 manifest 进入仓库。完成导入后，线上运行不再依赖该本地目录。

## 私有资源

旧项目 11 张图片和 10 份 PDF 上传到现有私有 bucket `ielts-workbench-private-337893304981` 的 `editorial/` 前缀。

Worker 使用最小权限 Google Cloud 服务账号读取资源，并通过以下登录态接口输出：

```http
GET /api/v1/editorial/assets/:asset_id
```

接口支持 `Range`，便于 PDF 阅读；响应不暴露 bucket 地址、服务账号或签名凭据。对象 key 只由数据库映射产生，客户端不能传任意 GCS 路径。

## 安全、隐私与费用控制

- 所有搜索、生成、文章与资源端点都要求当前登录会话。
- 搜索和生成 POST 复用现有 same-origin 检查。
- 搜索限速为每会话每分钟 10 次；生成限速为每会话每小时 6 次。
- 服务端 Secret：`GEMINI_API_KEY` 和编码后的 Google 服务账号凭据；服务账号仅获得 Agent Search 查询与该私有 bucket 的必要对象权限。
- 非敏感配置：Google Cloud project、Agent Search engine、GCS bucket 名。
- Worker 日志不记录搜索正文、来源全文、Gemini 输出、API key、OAuth token 或服务账号私钥。
- 构建产物审计新增 Google 私钥、OAuth Bearer token 和搜索配置泄漏检查。
- 不自动搜索、不批量抓取、不在后台推荐文章；只有用户提交搜索和点击生成才产生调用。
- Agent Search 与 Gemini 按实际调用计费；命中既有文章不会再次生成。

## 错误处理

- Agent Search 未配置或不可用：搜索区显示简洁错误，已有外刊仍可正常阅读。
- 无结果：保留搜索框并显示“没有找到可用文章”。
- 搜索结果已过期：要求重新搜索，不接受旧 URL 直传。
- URL Context 无法读取、内容为付费墙、登录页、音视频或被判定为 unsafe：任务标记 `source_unavailable`，不保存文章。
- Gemini 配额、认证、超时或结构错误：复用稳定 provider 错误映射，任务可由用户重新发起。
- 用户刷新：同一登录会话从 D1 恢复活动任务；成品写入站点资料库后可在其他已登录设备阅读。
- 用户取消：Worker 取消并删除 Gemini Interaction，任务标记 `cancelled`。

## 测试与验收

### 自动测试

- Agent Search 请求、OAuth token 缓存、响应映射、摘要清洗和异常状态。
- 搜索认证、same-origin、限速、结果过期和会话隔离。
- 生成任务创建、轮询、取消、重复 URL 去重和 Gemini Interaction 删除。
- URL Context 成功、不可访问、unsafe、配额、拒绝和无效 JSON。
- 外刊 schema、来源 URL 一致性、条目数量、双语字段和空值策略。
- GCS 资源鉴权、对象映射、`Range`、缓存和路径穿越防护。
- 客户端搜索、结果、生成进度、资料库、阅读路由和键盘可访问性。

### 内容与迁移验收

- 迁入后恰好可见 3 篇旧外刊。
- 11 张旧图片均能在登录后加载。
- 10 份 PDF 均出现在对应的“原稿档案”中并可打开。
- 旧来源、作者、段落、学习笔记、Article Map 和 Expression Bank 数量与原文件核对。

### 视觉验收

- 对旧 3 篇文章分别生成 1440px 和 430px 截图，与 6 份原 HTML 对照。
- 检查标题、跳转栏、双语对齐、图片过渡、章节交界、学习笔记和底部复习模块。
- 不允许水平溢出、卡片截断、字体回退异常、按钮断字或大块无意义留白。

### 发布验收

- 完整 client/worker tests、typecheck、production build 和 artifact audit 通过。
- 使用测试关键词完成一次生产搜索。
- 选择一篇公开、无付费墙文章，完成一次生产 Gemini 生成并在电脑与手机宽度打开。
- 从同一 commit 推送私有 GitHub，并通过现有 Sites 项目部署。

## 本里程碑不做

- 粘贴正文、手工 URL、TXT/MD 上传。
- 任意全网爬虫或付费墙绕过。
- 自动定时推荐与批量生成。
- 第三方媒体图片复制。
- 公共分享、多人协作编辑或文章评论。
- 把学习改写称为来源全文、官方译文或官方 IELTS 材料。
