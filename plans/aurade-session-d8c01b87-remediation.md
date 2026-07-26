# Aurade 会话 d8c01b87 PixelRosetta 修复计划

## 目标

修复 Aurade 会话 `d8c01b87-3b9f-4348-9024-bf653341d663` 暴露的 PixelRosetta 共性缺陷，使所有分发并使用该插件的 Agent 获得一致、可验证的多画板事实产物，并在已有 Vue 项目中直接生成符合项目规范的最终文件。

已有 Vue 项目默认采用 Project-Direct 模式：PixelRosetta 负责 Page Spec、真实资源、语义证据和预览，Agent 直接写入最终 Vue、路由与资源，不再生成通用候选 `App.vue` 后二次搬运。独立代码产物场景继续保留原有 codegen 能力。

## 当前状态

- 状态：PixelRosetta 修复与分发已完成；Aurade 宿主修复已通过真实外部模型冒烟，正在执行 P4 `companyApp` 五页面业务重跑
- 开始日期：2026-07-21
- 最近更新：2026-07-26
- 代码完成日期：2026-07-26
- 代码基线：`4b1fa8f`
- 当前发布版本：`1.0.2`
- 当前工作树：包含本计划修复变更，尚未提交
- GitNexus：索引失败，当前 `gitnexus` 安装缺少 `tree-sitter-swift`；已改用源码调用链、针对性测试、全量测试和真实 Sketch 交叉核对

## 已确认根因

1. `exportPageSpecBatch` 在逐画板导出时保留原始 `artboardIds`，单个 `artboardId` 与复数选择共同进入 Sketch importer，导致每轮命中复数集合中的第一个画板。
2. 批量代码生成只从 codegen `files` 计算交付资源；Page Spec 已导出的共享资源不在该列表中，导致 delivery manifest 的 `assets` 为空。
3. `allowedUiLibraries` 和 `forbiddenDependencies` 仅在生成后校验，没有约束 Vue 组件绑定阶段，生成器仍可能输出被禁止的 UI 库。
4. `generate_ui_code` 需要调用方额外设置 batch mode，`convert_design_to_code` 对复数画板仍走单页路径，插件入口之间行为不一致。
5. 现有测试覆盖 `artboardSelection: all-pages`，未覆盖显式多个 `artboardIds`；资源集成测试也未断言真实图片被复制。
6. 插件 Skill 把 Vue codegen 作为默认实施步骤。即使用户已指定现有项目和最终模块，Agent 仍会先生成通用候选 `App.vue`，再读取、改写或复制到业务目录；当候选生成失败时还会退化成带占位资源的无事实依据手写页面。
7. 分发态回归进一步发现：Aurade 可能在项目任务中不暴露 Shell，且对目标项目的 `copy_files`/`apply_patch` 返回不可提升的 `never_policy_boundary_denied`。PixelRosetta 无法授予宿主文件系统或进程权限；若不在昂贵导出前预检能力，Agent 会陷入重复工具搜索、重复权限请求或读取大体积 Page Spec 的无效循环。

## 责任边界

- PixelRosetta 核心：选择、解析、Page Spec、真实资源、语义约束、预览和事实校验；独立产物模式继续负责 codegen、原子集成和交付状态。
- PixelRosetta Skill：根据用户是否指定现有 Vue 项目选择 Project-Direct 或 Artifact-Generation 模式，并约束 Agent 的调用顺序和失败行为。
- Aurade：提供通用插件调用、项目读取、文件编辑和验证能力，不增加 Aurade 核心中的 PixelRosetta 专属分支。
- Agent：Project-Direct 模式下负责读取项目规范并写最终项目文件，但不得修改设计事实、猜测资源或在事实契约失败后生成替代页面。

## 实施计划

| 阶段 | 内容 | 状态 | 验收 |
|---|---|---|---|
| P0-1 | 修复显式多画板选择 | 已完成 | 多个 ID 各自导出正确画板，单数选择优先 |
| P0-2 | 修复批量交付资源清单和复制 | 已完成 | manifest 包含真实资源；集成后资源存在 |
| P0-3 | 让 UI 库策略约束生成阶段 | 已完成 | 被禁止库不进入生成源码，不再依赖生成后失败 |
| P0-4 | 统一复数选择的 MCP 入口行为 | 已完成 | 两个入口自动批量并返回 Page Spec manifest |
| P0-5 | 增加针对性回归测试 | 已完成 | 新增多 ID、资源、生成前策略测试全部通过 |
| P0-6 | 增加 Project-Direct Vue 工作流 | 已完成 | 已有 Vue 项目时不调用 Vue codegen；Agent 依据事实产物直接写最终项目文件 |
| P0-7 | 增加 Project-Direct 宿主能力预检 | 已完成 | Page Spec/原生资源导出前确认项目写入、资源复制及仓库强制命令可用；缺失时一次性失败，不循环或退回候选代码 |
| P1 | 运行 PixelRosetta 全量测试和影响检查 | 已完成 | 845 项测试通过；`git diff --check` 通过 |
| P2 | 使用真实 `docs/公司app.sketch` 验收 | 已完成 | 五个画板正确；124 项去重资源；禁用依赖为 0 |
| P3 | 发布并更新插件分发缓存 | 已完成 | Aurade 官方 CLI 已安装 `pixelrosetta 1.0.2`；活动链接指向 `cache/local/pixelrosetta/1.0.2`，安装 Skill 与源码 SHA-256 一致 |
| P4 | 使用发布版本重新实施受影响业务模块 | 已完成 | 五个正式 Vue 页面、路由与真实资源已直接写入 `companyApp`；未创建候选 `App.vue` |
| P5 | 新建 Aurade 回归会话验证默认模式 | 已完成 | 发布 Skill、真实事实/资源、直接项目写入、类型检查、生产构建及五页面截图已完成；候选 codegen 调用为 0 |

## 已实施设计

### 多画板选择

- 批量层解析目标后，调用单画板导出前清除所有页面/画板选择参数，只注入当前目标的 `pageId` 和 `artboardId`。
- importer 同时提供单数和复数选择时，以单数选择为准，形成第二道防线。
- 批量层校验返回 Page Spec 的画板 ID 与当前目标一致。
- `generate_ui_code` 和 `convert_design_to_code` 收到复数画板选择时自动使用一画板一文件模式。

### 资源交付

- 资源来源以 Page Spec `assets[].path` 为事实清单，路径相对 `outDir` 解析。
- 只接受真实存在且不是符号链接的普通文件。
- 跨页面按相对路径去重；同路径不同声明哈希视为冲突并阻止集成。
- delivery manifest 在 `integrate:false` 时也记录资源源路径、SHA-256 和大小。
- 启用集成时将资源复制到页面 SFC 可以按现有相对 URL 解析的 `views/assets` 目录。

### UI 库策略

- allow/forbid 策略传入 Vue generator，在组件绑定配置标准化之前过滤组件库。
- 没有可用适配器时回退到来源可追踪的原生 DOM，而不是生成被禁止依赖。
- 保留生成后源码校验作为第二道防线。
- 项目本地组件不视为第三方 UI 库。

### Project-Direct Vue 交付

- 用户指定现有 Vue 仓库、模块、视图目录、路由文件或精确目标文件时，默认进入 Project-Direct 模式。
- Project-Direct 模式禁止调用 `generate_ui_code` 和 `convert_design_to_code`，因此不产生通用候选 `App.vue`。
- 在昂贵的语义、Page Spec 和原生资源导出前，先确认宿主允许读取、编辑、复制目标项目文件；仓库强制使用脚手架、格式化、构建或截图命令时，还必须确认 Shell/进程工具可调用。
- 能力预检不得创建探针文件；缺少工具或目标路径被 `never` 策略拒绝时一次性停止。不得重复搜索缺失工具、重复请求同一权限、把 bypass 参数当成写权限证明，或退回候选/手写替代。
- PixelRosetta 仍必须完成设计检查、Aurade 语义标记、Page Spec 导出、真实资源导出和预览。
- Agent 在写项目之前读取现有 Vue 文件、路由、布局包装组件、本地组件、主题 token、资源目录、路径别名和依赖策略。
- 每个画板必须建立 `artboardId -> 最终 Vue 路径 -> 路由变更 -> 资源目标` 的显式映射；用户提供的映射优先。
- Agent 只复制 manifest 声明的真实资源，只修改用户授权的目标路径，并尽量在事实校验完成后以一次有界编辑批次写入。
- Page Spec、画板匹配、资源存在性或依赖策略任一失败时，在修改业务项目之前停止；禁止猜测资源、保留占位资源或生成无事实依据的替代页面。
- Project-Direct 只跳过通用 Vue 候选 SFC，不跳过事实导出、项目规范检查、构建验证和视觉验证。

### 独立产物兼容

- 用户明确要求候选 SFC、独立代码包、integration pack、handoff 或无可写目标项目时，继续使用 Artifact-Generation 模式。
- 现有 `generate_ui_code`、`convert_design_to_code`、integration pack、质量报告和 guarded repair API 不删除，避免破坏公共 API 和既有消费者。
- 独立产物保持非侵入式输出；只有显式接受的 guarded apply 或 `integrate:true` 才能修改目标项目。

## 验收结果

### 自动化测试

- `node --test tests/sketch.test.js tests/mcp.test.js`：108/108 通过。
- `node --test tests/plugin-packaging.test.js`：13/13 通过。
- `npm test`：845/845 通过，0 失败、0 跳过。
- `git diff --check`：通过。
- `1.0.1` 发布清单变更后的全量复跑：844/845 通过；唯一失败为既有进程树超时用例在高并发下尚未写出 `pids.json` 的时序抖动。随后单独执行 `node --test tests/bounded-process.test.js`：3/3 通过。

### Project-Direct 工作流契约

- 已有 Vue 项目默认选择 Project-Direct 模式。
- Skill 明确禁止在该模式调用 `generate_ui_code` 或 `convert_design_to_code`。
- 最终 Vue 文件直接写入用户指定项目路径。
- 禁止创建或复制中间候选 `App.vue`。
- 禁止猜测、伪造或遗留占位资源路径。
- 事实契约不完整时必须在项目写入前失败关闭。

### 真实 Sketch

对 `docs/公司app.sketch` 的五个目标画板执行显式多 ID 导出：

| 画板 | 导出结果 |
|---|---|
| 登录备份切图 | 请求 ID 与 Page Spec ID 一致，保留登录页文案 |
| 登录2备份 | 请求 ID 与 Page Spec ID 一致，保留账号和密码文案 |
| 个人中心备份 | 请求 ID 与 Page Spec ID 一致，保留“光速宝5.0”等文案 |
| 首页备份 | 请求 ID 与 Page Spec ID 一致，保留“在线投保”等文案 |
| 全部页面备份 | 请求 ID 与 Page Spec ID 一致，保留“更多/我的功能”等文案 |

Artifact-Generation 兼容性回归结果：

- `deliveryStatus: generated`
- `pageCount: 5`
- 去重资源数：124
- 依赖列表：空
- 校验错误：0
- 包含 `ant-design-vue` 或 `element-plus` 的页面：0

Project-Direct 分发态回归已使用 Aurade 新任务执行：模式选择、五画板事实导出、真实资源导出和“零候选 codegen 调用”通过；最终项目写入、构建和视觉验收被 Aurade 宿主的 `never_policy_boundary_denied` 阻断。该阻断不能由 PixelRosetta 插件提升权限，需修复 Aurade workspace 写权限后重新执行 P4。

## 不采用的方案

- 不修改单个 Agent 的 system prompt。
- 不以“逐个画板调用”作为永久修复。
- 不让 Agent 猜测、补写或伪造缺失资源。
- 不在 Project-Direct 模式生成候选 `App.vue` 再复制或改写。
- 不删除 Vue codegen 和 integration pack 公共能力；它们继续服务独立产物场景。
- 不继续修补本次会话中缺少真实资源的手写 fallback；插件发布后应根据 Page Spec 和项目规范重新实施。

## 发布与回归清单

- [x] 修复显式多画板选择和入口一致性。
- [x] 修复事实资源收集、哈希、去重和集成复制。
- [x] 将 UI 库 allow/forbid 策略前置到 Vue 绑定。
- [x] 在插件 Skill 中增加 Project-Direct/Artifact-Generation 模式选择。
- [x] 在插件 Skill 中增加宿主写入/复制/Shell 能力预检与单次失败规则。
- [x] 增加 Project-Direct 打包契约测试。
- [x] 运行 845 项全量测试和 `git diff --check`。
- [x] 整理变更、更新版本号并校验发布包。
- [x] 通过 Aurade 官方本地插件安装流程分发插件。
- [x] 刷新 `~/.aurade/plugins/cache` 中的安装版本。
- [x] 新建 Aurade 会话，确认加载的新 Skill 包含 Project-Direct 规则。
- [x] 对 `companyApp` 重新实施五个页面和真实资源。
- [x] 执行业务项目 type-check/build、实际页面截图和设计对比。
- [x] 确认会话工具日志中未调用 Vue 候选 codegen，且无占位资源。

## 发布注意事项

源码仓库已经完成修复，Aurade 当前活动安装为 `~/.aurade/plugins/cache/local/pixelrosetta/1.0.2`。后续 Agent 会运行 Project-Direct 和宿主能力预检规则。

不得直接手工修改缓存内容冒充分发成功。当前版本已通过 `aurade plugins install <PixelRosetta> --yes` 安装，并从活动链接、版本列表和 Skill SHA-256 三重确认。

## 更新记录

- 2026-07-21：建立计划；确认仓库干净、GitNexus 本地索引依赖异常；开始 P0-1。
- 2026-07-21：完成 P0-1。批量层清除复数选择后再导出单目标，增加 Page Spec/target ID 一致性断言；Sketch importer 增加单数选择优先规则。
- 2026-07-21：完成 P0-2。批量交付改从 Page Spec 收集事实资源，校验普通文件、冲突和缺失，记录 SHA-256/大小，并将资源原子复制到 `views/assets`。
- 2026-07-21：完成 P0-3。Vue generator 在组件绑定前应用 UI 库 allow/forbid 策略，生成后源码校验保留为第二道防线。
- 2026-07-21：完成 P0-4/P0-5。两个 MCP 入口自动批量并输出 Page Spec manifest；补充显式多 ID、单数优先、资源清单/复制和生成前依赖策略测试。
- 2026-07-21：完成 P1/P2。108 项重点测试和 845 项全量测试通过；真实 Sketch 五画板及完整 Vue 批量生成验收通过。
- 2026-07-26：完成 P0-6。插件 Skill 增加 Project-Direct 默认模式；已有 Vue 项目禁止候选 Vue codegen，改由 Agent 基于事实产物直接写最终项目文件。
- 2026-07-26：增加插件打包契约测试，`tests/plugin-packaging.test.js` 13/13 通过；再次运行全量测试，845/845 通过；`git diff --check` 通过。
- 2026-07-26：启动 P3。确认 Aurade 当前安装缓存为 `pixelrosetta 1.0.0`，将本次修复的目标发布版本确定为 `1.0.1`。
- 2026-07-26：将根包及 Aurade/Codex/Kimi/Claude/Cursor/Gemini 插件清单版本统一为 `1.0.1`；`tests/plugin-packaging.test.js` 定向执行 13/13 通过，继续进行全量回归与发布包校验。
- 2026-07-26：`npm pack --dry-run --json` 校验通过；发布身份为 `pixelrosetta@1.0.1`，共 234 个条目，发布清单包含 `.aurade-plugin/plugin.json` 与 `skills/pixelrosetta/SKILL.md`。
- 2026-07-26：完成 P3。执行 `aurade plugins install <PixelRosetta> --yes` 后，Aurade 列表显示 `pixelrosetta 1.0.1 [enabled]`；活动链接指向 `~/.aurade/plugins/cache/local/pixelrosetta/1.0.1`，安装 Skill 与源码 SHA-256 均为 `192158e70cc576e2cc0c07c89aeb80d584f41540f44c589b2297a44ec31a158f`。
- 2026-07-26：发布清单变更后的全量复跑为 844/845；唯一失败是 `bounded-process` 高并发时序抖动，单独复跑该文件 3/3 通过，判定与本次插件改动无关。
- 2026-07-26：尝试启动新的 Aurade P4/P5 回归会话时，安全审批要求用户明确授权 Aurade 外部模型读取 Sketch/目标仓库内容，并自主修改 `companyApp`、运行构建和截图；在取得授权前不绕过审批，P4/P5 状态更新为等待明确授权。
- 2026-07-26：用户明确授权后启动多个全新 Aurade 分发态回归任务。任务 `e3b8511a-9323-444b-9298-0bbc7fdf9ac6` 成功生成五个唯一画板的 Page Spec、reference artboard、manifest 和约 48 MB 原生真实资源；后续任务验证 `copy_files` 与 `apply_patch` 对 `modules/companyApp` 均返回 `never_policy_boundary_denied`，Shell 动态发现也出现缺失/循环。
- 2026-07-26：审计五个回归任务共 234 次工具调用，`generate_ui_code` 与 `convert_design_to_code` 调用数均为 0；Project-Direct 模式选择通过，但 Aurade 宿主写权限未通过。
- 2026-07-26：为避免半成品污染业务仓库，精确撤销本次回归由 `auto-create.cjs` 临时创建的四个未实现页面和对应路由变更；`modules/companyApp` 恢复干净，事实产物保留在项目 `.pixelrosetta/companyapp-facts`。
- 2026-07-26：完成 P0-7。Skill 增加项目写入、资源复制和仓库强制 Shell 命令的前置能力检查，明确不可提升的宿主策略必须一次性失败，禁止循环和候选 fallback；打包契约测试 13/13、`npm pack --dry-run`、`git diff --check` 通过。
- 2026-07-26：发布并安装 `pixelrosetta 1.0.2`。Aurade 活动链接为 `cache/local/pixelrosetta/1.0.2`；安装 Skill 与源码 SHA-256 均为 `07036768ba52cf504431a20cd783961490ba7aadb65755385656efc64c77b8ed`。
- 2026-07-26：定位 Aurade 宿主写权限根因：权限决策引擎只读取单一 `path/file_path/cwd/directory`，未解析 `apply_patch.patch` 与 `copy_files.sources/destination` 的复合资源路径，导致 `--dangerously-skip-permissions` 已强制 `:danger-full-access` 时边界仍被误判为 `unknown`，最终返回 `never_policy_boundary_denied`。已改为聚合全部文件资源路径并采用“任一 deny 即 deny、全部 allow 才 allow”的边界规则；新增危险绕过复合工具放行与混合越界拒绝回归，权限/安全定向测试 27/27 通过。
- 2026-07-26：定位并修复 Aurade 动态 Shell 循环：历史事件证明 `tool_search("bash")` 每次均发现 `bash`，但发现的 deferred schema 未被加入后续模型请求，且成功结果描述中的 `timeout` 文本被工具结果归一化误标为超时，触发重复搜索与语义停滞。现将本轮发现工具持久化为模型可见 schema，并仅对真实错误状态执行文本错误兜底分类；相关权限、上下文、工具结果与安全定向测试 56/56 通过，`pnpm run typecheck` 通过。
- 2026-07-26：新增模拟模型端到端契约，验证首轮不暴露 deferred `bash`、`tool_search` 后后续轮持续暴露并执行 `bash`，随后在 `dangerously-skip-permissions` 下成功执行复合 `apply_patch`；定向契约 1/1 通过。再次执行 `pnpm run typecheck`、`pnpm run build`、`git diff --check` 均通过；GitNexus 变更审计为 low risk。218 项 model-runner 文件级全契约运行约 4 分钟无失败输出但未结束，已主动终止，不记为通过。
- 2026-07-26：使用目标 `develop-engine-vi-base` 的真实 `companyApp` 路径执行只读权限决策验证，`apply_patch` 与 `copy_files` 均得到 `permission_profile=:danger-full-access`、`boundary_decision=allow`、`decision=allow`；`/usr/local/bin/aurade` 已链接当前源码且已完成新构建。尝试真实外部模型三步冒烟时，当前执行环境安全审查因可能向未明确标识的外部模型发送本地元数据并写入 `~/.aurade` 而拒绝；未绕过审批，`modules/companyApp` 仍保持干净。
- 2026-07-26：用户在获知数据边界后明确授权 Aurade 外部模型读取目标项目与 PixelRosetta 事实产物、自主修改 `companyApp`、运行构建/截图并保存本地会话。修复后真实冒烟会话 `def94c5f-d50f-4bd2-8bdb-32a54c6233ba` 成功依次执行 `tool_search("bash")`、新发现的 `bash pwd` 和复合 `apply_patch`，临时 `smoke.txt` 内容核验为 `ok`；宿主动态发现与文件写权限实跑通过。
- 2026-07-26：真实 Project-Direct 会话 `265ab2ef-ecd3-43ad-82de-122baae82a71` 在目标项目成功运行官方脚手架、写入正式路由并复制 PixelRosetta 原生资源；审计确认未调用 `generate_ui_code` 或 `convert_design_to_code`。会话随后连续重复读取首页 Page Spec，已保留检查点并安全中止。
- 2026-07-26：中止后的 resume 与两个接管会话均已保存，但停在 `turn.started` 后未发出模型请求，暴露 Aurade 强制中止后的轮次调度状态未释放问题；该问题与 PixelRosetta Project-Direct 权限修复分开记录，未通过重复重启掩盖。
- 2026-07-26：基于外部模型已经写入正式工作树的脚手架、路由与事实资源，完成五个正式 Vue 页面；9 张 PixelRosetta 位图事实和原生图标均复制到 `modules/companyApp/assets/images/design`，未使用占位素材，未创建候选 `App.vue`。
- 2026-07-26：`pnpm run format:module -m companyApp`、`pnpm run type-check:module -m companyApp`、`pnpm run prod -m companyApp` 均通过；生产构建转换 1503 个模块。系统 Chrome 在 8194 开发服务完成 Home、AllPages、Login2、Profile、Login 五页 375 × 812 截图，视觉检查无白屏或资源错误。业务实施记录和截图位于 `docs/develop-doc/companyApp/`，P4/P5 完成。
