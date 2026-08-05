# IELTS Workbench Pandaily 高保真整站重构

## 1. 目标

把 IELTS Workbench 从“米灰背景上的通用白卡工具站”重构成一套接近 Pandaily 的英文数字杂志式学习产品。

本次不是更换配色，而是同时重做：

- 双层页头与全站导航节奏；
- 首页主视觉拼贴；
- 图片比例与内容密度；
- 英文衬线标题、中文界面字体和元信息层级；
- 练习、资料库、复盘、词汇与外刊的统一内容流；
- 作答页和阅读器的文章详情布局；
- 桌面、平板和手机响应式规则。

采用已确认的方案 B：**高保真复刻 Pandaily 的视觉语法，保留 IELTS Workbench 已有路由、业务数据、学习闭环和隐私边界。**

不复制 Pandaily 的 Logo、商标、新闻正文或专有图片，只复用其可观察到的布局、排版、密度和交互语言。

## 2. 与既有规格的关系

本规格完整取代 `2026-08-03-pandaily-editorial-card-redesign-design.md` 的视觉决定。以下旧决定不再成立：

- 全站米灰画布；
- 所有功能块都包进白色圆角卡片；
- 依赖阴影和漂浮感建立层级；
- 首页只保留一张独立主任务卡；
- 普通内容流普遍使用 8px 圆角卡片。

`2026-07-29-learning-loop-information-architecture-design.md` 继续作为信息架构依据：一级导航仍是 `今日 / 练习 / 复盘 / 资料库`，设置是次级入口，资料库负责发现，练习负责执行，复盘负责处理证据，今日负责下一步调度。

题库、作答、自动核对、Gemini、外刊、词汇卡、历史记录、登录和本机存储契约不因视觉重构而改变。

## 3. 设计判断

Pandaily 首页不是 SaaS Dashboard。它的识别度来自以下组合：

1. 纯白画布和接近整屏宽度的编辑栅格；
2. 一张大主图与两张次级内容组成的无缝拼贴；
3. Fraunces 衬线展示标题与 Manrope 无衬线正文的强角色分工；
4. 红色只出现在分类、CTA、品牌标语和 Hover；
5. 普通条目没有卡片底色、圆角或阴影；
6. 标题、图片、摘要和元信息构成稳定内容流；
7. 细灰线只承担频道、列表和元信息边界；
8. 手机端直接改为单列内容流，不压缩桌面拼贴。

测量基准为 2026-08-04 可访问的 [Pandaily 首页](https://pandaily.com/) 桌面版与手机版；实现以本规格记录的视觉规则为准，不依赖目标网站未来保持不变。

IELTS Workbench 应采用相同视觉语法，但内容映射为学习对象：

- 新闻分类 → Listening、Reading、Writing、Speaking、Mistake、Vocabulary、Editorial；
- Featured Story → 今日核心练习；
- Secondary Story → 到期复习、继续练习或短任务；
- Latest Strip → 最近学习动态；
- News Feed → 练习、收藏、外刊和复盘内容流；
- Article Page → 作答页、外刊阅读器和逐题复盘；
- Newsletter / Signals Band → 学习节奏和关键数据带。

## 4. 视觉 Token

### 4.1 颜色

```css
--canvas-home: #ffffff;
--canvas-detail: #f9fafb;
--surface: #ffffff;

--ink: #111111;
--heading: #161616;
--body-copy: #4e4e4e;
--muted: #6b7280;
--quiet: #8b8b8b;

--accent: #e53935;
--accent-strong: #df2f20;
--accent-hover: #cc0000;
--accent-soft: #fff0ef;

--rule: #cfcfcf;
--rule-soft: #d4d4d4;
--rule-light: #e5e7eb;

--signal-surface: #004c55;
--success: #315d49;
--error: #c62828;
```

约束：

- 首页和列表页使用纯白画布。
- 只有作答、文章、设置等详情型页面使用 `#f9fafb`。
- 红色不作为大面积页面背景。
- 正确、错误、选中状态不能只靠颜色表达，必须同时包含文字或图形状态。

### 4.2 字体

```css
--font-display: "Fraunces Variable", "IELTS CJK Serif", "Noto Serif SC", Georgia, serif;
--font-body: "Manrope Variable", "IELTS CJK Sans", "Noto Sans SC", "PingFang SC", sans-serif;
--font-utility: "Manrope Variable", "IELTS CJK Sans", sans-serif;
--font-data: "IBM Plex Mono", Consolas, monospace;
```

角色：

| 角色 | 字体 | 桌面参数 | 手机参数 |
| --- | --- | --- | --- |
| 首页主视觉英文标题 | Fraunces 600 | 38px / 1.02 | 30px / 1.02 |
| 分区标题 | Fraunces 600 | 40px / 1 | 32px / 1.04 |
| 内容卡英文标题 | Fraunces 600 | 20px / 1.08 | 20px / 1.1 |
| 中文页面标题 | Noto Serif SC 650 | 38–44px / 1.15 | 30–34px / 1.2 |
| 详情页 H1 | Manrope 700 | 36px / 40px | 24px / 30px |
| 英文阅读正文 | Manrope 400 | 18px / 1.625 | 17px / 1.65 |
| 中文界面正文 | Noto Sans SC 400 | 16–17px / 1.65 | 16px / 1.65 |
| 导航 | Manrope 600 | 11px，0.08em | 12px |
| 分类标签 | Manrope 700 | 9–10px，0.12em | 10px |
| 计时、分数、题数 | IBM Plex Mono | 14–32px | 14–28px |

规则：

- 内容型英文标题使用 Fraunces，不能全站标题都使用粗无衬线。
- 按钮、表单、导航和详情页操作标题使用 Manrope / Noto Sans SC。
- 数字只在数据语境使用等宽字体，不把正文中的普通数字强制变成特殊字体。
- 标题不得手工插入换行；空间允许时保持一行，空间不足时自然换行。

### 4.3 间距与宽度

```css
--page-max: 1380px;
--detail-max: 1280px;
--reading-measure: 68ch;
--gutter-desktop: 32px;
--gutter-tablet: 24px;
--gutter-mobile: 20px;
```

采用 4px 基础间距，常用值为 8、12、16、20、24、32、40、48、64px。

首页分区之间通常为 40–56px，不保留为了“高级感”而产生的空白屏。列表条目依靠 16–28px 内部节奏和细线分组。

### 4.4 圆角与阴影

- 首页主视觉、普通内容卡、图片和频道区：0px 圆角，无阴影。
- 按钮和输入框：2–4px 圆角。
- 作答、文章、设置和登录详情面板：8px 圆角。
- 详情面板阴影仅允许 `0 1px 2px rgba(0,0,0,.05)`。
- 禁止玻璃卡、漂浮卡、大模糊阴影和 Hover 上移。

## 5. 全局页头

### 5.1 桌面

页头固定为两层，Sticky 置顶：

```text
┌ IELTS Workbench │ Learn English with evidence      搜索  设置  今日继续 ┐ 64px
├ 今日      练习      复盘      资料库                                    ┤ 38px
```

品牌层：

- 高约 64px；
- 左侧品牌字标，不复制 Pandaily 熊猫图标；
- 品牌后使用 1px 竖线；
- 红色 Fraunces 标语采用“Learn English with evidence”或等义短句；
- 右侧保留搜索、设置和一个当前最重要的 CTA；
- 背景 `rgba(255,255,255,.95)`，轻微 Backdrop Blur，无阴影。

交互归属固定为：搜索进入 `/library/practice` 并聚焦题库搜索框，设置进入 `/settings`，主要 CTA 深链到 Today Planner 当前的确切任务。页头不新增另一套搜索索引或推荐算法。

频道层：

- 高约 38px；
- 上下使用 `#d4d4d4` 细线；
- 导航间距约 40px；
- 当前频道使用红色文字或短红线，不使用粉色药丸背景。

### 5.2 手机

- 总高约 64–72px；
- 只显示品牌、当前 CTA 和菜单按钮；
- 红色标语与桌面频道栏隐藏；
- 菜单展开后纵向显示四个一级入口和设置；
- 不把桌面导航挤成两行。

## 6. 共享页面语法

### 6.1 Editorial Section Header

```text
── 约 30px 红色短线
Practice Library                              VIEW ALL
一句说明
────────────────────────────────────────────────────
```

- 标题使用 Fraunces / Noto Serif SC；
- 右侧操作使用 10–11px 大写或简短中文；
- 只使用一条必要的细灰线；
- 不包进卡片。

### 6.2 Lead Mosaic

桌面：

```text
grid-template-columns: minmax(0, 1.65fr) minmax(390px, 1fr);
height: 340px;
gap: 0;

┌──────────────────────────┬──────────────┐
│                          │ 次任务图片+文 │
│ 今日核心练习大图          ├──────────────┤
│ 左下标题、摘要、CTA       │ 次任务图片+文 │
└──────────────────────────┴──────────────┘
```

- 主图使用深色渐变蒙层；
- 文字位于左下，桌面内边距 32px，手机 24px；
- 主图标题最多显示合理行数，不用小容器强制断行；
- Hover 仅让图片缩放到约 1.035–1.04；
- 手机端三项完全上下堆叠。

### 6.3 Editorial Feed Card

普通卡片为开放式内容单元：

```text
────────────────────
[ 2.35:1 图片 ]
READING · 20 MIN · 12 QUESTIONS
Ancient Pigments
一句摘要，最多两行
继续 / 保存
```

- 卡片自身无背景、圆角和阴影；
- 顶部使用 1px 细线，内边距从 16px 开始；
- 图片约 2.35:1；
- 标题和摘要最多两行，完整名称可在详情页显示；
- Hover 只改变标题红色和图片轻微缩放；
- 收藏使用书签图标或文本动作，不使用方框标签。

### 6.4 Latest Strip

横向展示四个短状态：未完成练习、待复盘错题、到期词汇、最近外刊。桌面四列，平板两列，手机纵向。每项只显示日期/状态和两行标题，不重复说明功能。

### 6.5 Signal Band

深青色 `#004c55` 横向区块用于学习节奏和数据摘要。每个页面最多出现一次。它不是 Dashboard 卡片集合，而是一条内容插页；显示 2–4 个真正有用的数据和一个下一动作。

### 6.6 Detail Shell

作答、文章、复盘详情、设置使用：

- 页面背景 `#f9fafb`；
- 最大宽度 1280px；
- 主内容白底、8px 圆角、1px 浅边框、极轻阴影；
- 桌面主栏约 3/4，侧栏约 1/4，间距 32px；
- 手机单列，页面边距 16–20px；
- 文章或练习主图使用 16:9。

## 7. 页面映射

### 7.1 今日 `/`

对应 Pandaily 首页：

1. `FEATURED PRACTICE` Lead Mosaic：今日核心练习 + 两项次任务；
2. Latest Strip：未完成、错题、词汇和外刊；
3. `PRACTICE LIBRARY`：三列推荐练习流；
4. Signal Band：本周完成量、正确率或连续学习和一个下一动作；
5. `EDITORIAL READING`：最近外刊或可生成文章。

首个按钮必须打开确切练习或复习任务，不落回目录。

### 7.2 练习首页 `/practice`

对应 Category Landing：

- 顶部主内容是继续上次或开始当前推荐；
- Listening、Reading、Writing、Speaking 使用四个频道条目，而不是四张 SaaS 卡片；
- 每项包含图片、红色科目标签、标题、题数/时间和动作；
- “使用我的材料”是单独的次级工具入口；
- 全量题库继续位于 `/library/practice`。

### 7.3 作答 `/practice/:contentId`

对应 Article Detail：

- 顶部显示科目、来源、标题、时间、题数、已答；
- 桌面左侧文章/材料，右侧 Answer Sheet；
- Answer Sheet 可 Sticky，但不得比正文窄到导致选项拥挤；
- 手机上材料在前、答题区在后，并提供可见的“跳到答题”动作；
- 选项使用浅灰细边框，选中项使用红色状态；
- 提交后直接进入结果和复盘动作。

### 7.4 复盘 `/review`

对应 Latest / Briefing：

- 首屏只显示现在要处理的到期词卡、未复盘错题和待修改反馈；
- 普通项目复用 Editorial Feed Card；
- 统计使用单个 Signal Band；
- 历史趋势放在当前任务之后；
- 每个建议必须能“加入今日”或“再练一次”。

### 7.5 错题 `/review/mistakes`

固定结构为：题目、我的答案、正确答案、证据、错因、再练。默认列表采用紧凑 Editorial Feed；展开或进入详情后使用 Detail Shell。

### 7.6 词汇 `/review/vocabulary`

页面层级固定为：

1. 今日到期卡片；
2. 最近摘录内容流；
3. AI 摘录入口；
4. 材料与词卡管理。

学习基线只显示一行摘要，修改入口位于设置。卡片式复习可以保留可翻转面板，但外层页面继续使用同一套分区、标题和元信息系统。

### 7.7 收藏 `/library`

对应 Saved Stories：只显示已保存练习与外刊。卡片动作限定为开始/继续、加入稍后练、取消保存。工具、来源说明和接入状态不得混入。

### 7.8 题库 `/library/practice`

对应 All Posts：

- 顶部是一行搜索、科目和来源筛选；
- 桌面三列、平板两列、手机单列；
- 卡片统一为来源、图片、标题、题型、题数、时间和动作；
- 结果较多时分页或渐进加载，不使用左侧无限列表配右侧窄预览；
- PDF 和站内练习以同一层级展示，来源状态清楚但不过度说明。

### 7.9 外刊 `/library/editorial`

对应 Search + Editorial Feed：搜索框是首要入口，搜索结果与“我的外刊”使用相同卡片。生成完成后直接进入阅读器；失败时在对应结果位置说明原因和重试动作，不显示大型技术提示块。

### 7.10 外刊阅读器

采用 Article Detail，但正文宽度保持约 68ch。首屏为 16:9 或更宽的文章主图、标题、来源、摘要和阅读时间。摘录、文章结构和表达工具收进侧栏或文末学习区，不在正文前连续堆叠。

### 7.11 历史与进度 `/review/history`

最近 Attempt 是主内容流，趋势和薄弱项使用一个 Signal Band。每项建议必须带下一动作，不只展示数字。逐次复盘进入 Detail Shell。

### 7.12 来源 `/library/sources`

对应 Topic Desks：按官方样题、第三方练习、开源工具和参考资源分组，只负责目录与来源说明，不承担作答、收藏或进度。

### 7.13 设置与登录

设置使用 Detail Shell 和少量分组面板。登录使用一张摄影主视觉、一个口令输入框和一个进入按钮；删除宣传文案、实现说明和长期可见的技术提示。

## 8. 图片系统

图片方向调整为“电影截图式构图”：夜景、建筑、室内、对话双人镜头、桌面静物、道路和大景别都优先选择具有明确光线与镜头关系的画面。FilmGrab、Screenmusings、ShotDeck 和 Flim 可以作为人工选择构图、色彩与裁切方向的参考，但不能被当成无版权图库。

版权边界固定为：

- FilmGrab 明确说明其图片仅以 Fair Use 用于教育和参考，网站不拥有这些电影画面；
- ShotDeck 允许参考、研究、内部提案和个人项目，但明确禁止公开重新发布或分发；
- Flim 的条款明确禁止复制、分发或用其图片装饰网站，即使订阅也不构成网站发布许可；
- Screenmusings 未找到足以授权本站重新发布的明确许可，因此默认只作外部参考；
- 不从以上网站抓取、下载、热链或复制缩略图到 Git、公开构建或对象存储。

真正进入本站的电影画面必须满足下列任一条件：

1. 电影及具体截图在目标使用地区已进入公共领域，并有可核验的来源页；
2. 图片由权利人以 CC0、Public Domain Mark 或兼容本站再发布的开放许可发布；
3. 用户以后提供拥有明确网站使用权的素材，该素材只进入授权范围允许的存储位置，不默认提交 Git。

实现时可以根据上述四个参考站的色彩与镜头分类，重新从 Wikimedia Commons、Internet Archive 或其他权威来源寻找许可可验证的公共领域电影画面。不能只因为电影年代较早、能免费下载或某个截图站允许浏览，就推断截图可再发布。

`/library/sources` 新增“电影构图参考”分组，列出 FilmGrab、Screenmusings、ShotDeck 和 Flim 的外部链接、检索能力与使用边界。该分组不嵌入站外图片，不把访问参考站记作已完成学习。

继续保留 `web/src/client/assets/photography` 中已审核的 CC0 / 公共领域本地 WebP 作为可用基线，并保留 `web/docs/photography-licenses.md` 的来源台账。后续替换为公共领域电影画面时，必须逐张记录电影、时间点或画面说明、来源页、权利状态、下载日期和裁切处理。

规则：

- 不生成图片，不抓取或热链受限截图站图片；
- 同一练习在首页、题库和作答页复用同一张图；
- 动态外刊优先使用文章自身合法图片，缺失时使用确定性本地回退图；
- 图片只是视觉气氛，不作为题目证据，装饰图使用空 `alt`；
- 图片焦点由映射层管理，不在各页面重复硬编码；
- 加载失败保持相同比例的中性回退，不显示浏览器破图标。

## 9. 组件边界

新增或重构以下纯呈现组件：

- `EditorialMasthead`
- `ChannelNavigation`
- `EditorialSectionHeader`
- `LeadMosaic`
- `LeadStory`
- `EditorialStoryCard`
- `LatestStrip`
- `SignalBand`
- `DetailShell`
- `ArticleMeta`
- `AnswerSheetPanel`
- `EditorialEmptyState`

这些组件不得直接访问 API、localStorage 或业务 Store。TodayTask、PracticeIndexItem、EditorialArticle、Attempt、ReviewItem 通过现有页面或 adapter 映射到组件属性。

现有 `MediaFrame` 继续承担图片加载、焦点、比例和失败回退。通用 Card 不能继续作为所有布局的默认容器。

## 10. 数据流与功能边界

视觉重构不改变：

- Catalog 和题库来源；
- Today Planner 的优先级；
- Attempt 的提交和自动核对；
- Gemini 练习反馈与词汇摘录；
- 保存、稍后练和本机 Session；
- 外刊搜索和生成任务；
- 登录会话与云端/本机数据边界。

页面只重排这些数据的优先级与入口。业务数据为空时显示同一套 Editorial Empty State，明确提供下一动作；不能用假文章、假成绩或假学习动态填满版面。

## 11. 错误和降级

- 图片失败：显示固定比例中性回退，页面不跳动。
- Catalog 失败：保留搜索/重试入口，不渲染空白栅格。
- Attempt 保存失败：明确说明本次结果是否仅保留在当前设备。
- Gemini 失败：练习仍视为完成，提供稍后重试反馈/摘录。
- 外刊搜索或生成失败：错误留在对应内容流位置，不使用全屏报错。
- 本机存储不可用：练习仍可进行，但明确提示草稿、收藏或复盘无法持久保存。
- 外部来源被阻止：不嵌入错误页，显示来源信息和“打开来源”。

## 12. 响应式

标准断点：

- `<640px`：单列；
- `640–767px`：部分内容采用左右小卡；
- `768–1023px`：两列内容流，显示完整品牌层；
- `≥1024px`：Lead Mosaic 双栏，内容流三列；
- `≥1280px`：Latest Strip 四列。

必须检查：

- 1440×900；
- 1024×768；
- 768×1024；
- 390×844。

手机不得出现：横向滚动、窄按钮断字、标题被人为截成奇怪两行、答题区过窄、桌面导航挤压、多余空白屏。

## 13. 动效与交互

- 图片 Hover 缩放 1.035–1.04；
- 标题 Hover 变红；
- 页头 Sticky；
- 按钮和表单使用 120–180ms 状态过渡；
- 不使用卡片上浮、散落入场动画或视差；
- `prefers-reduced-motion` 下关闭图片缩放和非必要过渡；
- 键盘焦点使用清晰红色 Focus Ring。

## 14. 迁移边界

这是一次整站视觉重构，但不允许靠在旧 CSS 文件末尾增加一层主题覆盖完成。

迁移顺序：

1. 更新 Token、基础字体和页面画布；
2. 重构 AppShell 与双层 Masthead；
3. 建立 Editorial Section、Lead Mosaic、Feed Card、Signal Band 和 Detail Shell；
4. 迁移今日、练习首页和资料库；
5. 迁移作答、结果、外刊阅读器和逐题复盘；
6. 迁移复盘、词汇、历史、来源、设置和登录；
7. 删除失去消费者的旧卡片、圆角和阴影选择器；
8. 完成全站桌面与手机视觉回归。

每一阶段都必须保持站点可运行。不能先删除旧页面再等待后续补回，也不能重写与本任务无关的后端逻辑。

## 15. 验证

代码验证：

- `npm run typecheck`
- `npm run test:client`
- `npm run test:worker`
- `npm run build:sites`
- Public artifact audit

视觉验证页面：

- 今日；
- 练习首页；
- 阅读作答；
- 练习结果；
- 复盘首页；
- 错题；
- 词汇；
- 收藏；
- 题库；
- 外刊列表；
- 外刊阅读器；
- 历史/进度；
- 设置；
- 登录。

浏览器验收：

- 首页主视觉在 1440px 与 Pandaily 一样体现“大主故事 + 两个次故事”；
- 首页、练习和题库不再是一组同款白色圆角卡片；
- 普通卡片计算样式没有圆角和阴影；
- 详情页仍具备稳定白色内容面板；
- 桌面和手机无水平溢出；
- 图片全部成功加载或稳定回退；
- 本地电影画面均在许可台账中有可核验来源，页面不存在来自 FilmGrab、Screenmusings、ShotDeck 或 Flim 的图片热链；
- Today → Practice → Result → Review → Next Task 的交互不退化；
- 可用空间允许时标题保持一行；
- Answer Sheet 在桌面和手机都能完整作答与提交。

## 16. 完成标准

同时满足以下条件才算完成：

1. 用户第一眼能识别出 Pandaily 式数字杂志结构，而不是仅识别到红色主题；
2. 全站使用同一套双层导航、分区标题、内容流、图片比例和元信息体系；
3. 首页拥有高保真 Lead Mosaic、Latest Strip、三列内容流和 Signal Band；
4. 普通页面不再依赖白色圆角卡片和阴影分区；
5. 作答、文章和设置详情页保留受控的 8px 白色面板；
6. 已有 CC0 / 公共领域图片在核心页面真实显示；
7. 电影截图参考站仅作为外部构图索引，仓库和构建中不包含其未授权复制品或热链；
8. 练习、自动核对、AI、复盘、词汇、外刊、登录和数据保存仍可用；
9. 1440px、1024px、768px 和 390px 视口均通过视觉与交互检查；
10. Typecheck、Client Tests、Worker Tests、Sites Build 和 Artifact Audit 全部通过；
11. 旧的全站米灰白卡视觉规则被删除，而不是被另一层覆盖隐藏。
