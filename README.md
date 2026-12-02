# DevTrail · 开发轨迹

Windows 优先的离线桌面工具，用于集中维护项目目录、开发日志、里程碑与 Markdown 技术文档。技术栈：Electron 42、React 19、TypeScript、Ant Design、SQLite（better-sqlite3）。

## 当前交付状态

已通过 TypeScript、ESLint、32 组真实 Electron + SQLite 业务集成检查，以及桌面操作、公司分组、活动时间线、日志模板和项目待办的端到端测试。Windows x64 NSIS 安装包已生成；断网运行未在此次验证范围内。

## 运行

建议 Node.js 26（Node 内置 SQLite 测试需要此版本），npm 11.20.0。依赖已经锁定，不要直接升级 Electron 或 better-sqlite3：两者的 ABI 必须匹配。

```powershell
npm ci
node node_modules/electron/install.js
npm run dev
```

首次安装需要访问 npm 和 Electron 的二进制下载源。如果 Electron 下载失败，请检查网络限制；如安全沙箱阻止下载，可在设置 → 安全中心关闭沙箱后重试，或在自己的终端执行安装。不要把打包后的 `out/renderer/index.html` 当独立网页使用：它依赖 Electron preload。

```powershell
npm run lint
npm run typecheck
npm run test:domain
npm run test:renderer
npm test
npm run test:e2e
npm run dist:win
```

- `test:domain`：用 Node 内置 SQLite 适配器运行真实业务 Service/Repository 和 SQL，不验证 Electron ABI。
- `test:renderer`：使用已安装的 Microsoft Edge 验证 React 页面，IPC 使用模拟数据，不验证真实数据库。
- `npm test`：用真实 Electron 和 better-sqlite3 执行业务集成测试。
- `test:e2e`：用 Playwright 启动真实 Electron，测试项目→里程碑→日志→文档→检索→回收站。
- `dist:win`：生成 Windows x64 NSIS 安装包，输出到 `release/windows-setup/`。安装包未配置代码签名，保留 Electron 默认图标。
- `pack:win`：生成 Windows 解包目录。

### macOS 打包

在 Mac 上进入项目根目录，安装依赖并构建应用。

```bash
npm ci
npm run build
```

根据目标 Mac 的芯片选择一条打包命令。

| 目标 Mac | 打包命令 |
| --- | --- |
| Apple 芯片（M 系列） | `npx electron-builder --mac dmg --arm64` |
| Intel 芯片 | `npx electron-builder --mac dmg --x64` |

打包完成后，在 `release/` 找到对应的 `.dmg`。用户打开 `.dmg`，将 DevTrail 拖入「应用程序」即可安装。安装包内含运行环境和 SQLite，用户无需安装 Node.js、npm 或 SQLite。

macOS 打包和安装尚未在本项目中实测。公开分发时请核对 macOS 代码签名和 Apple 公证状态。

## 功能与操作

1. 从侧栏「项目分组」新建分组。新建项目时输入名称并选择本地目录，可补充说明、状态、标签和置顶，也可在新建或编辑时选择「所属分组」。侧栏切换分组会筛选项目、日志、文档及搜索结果。只有存在未归组项目时才显示「未分组」筛选与移动目标；没有未归组项目时不会显示。删除分组会将其项目移到「未分组」，项目、目录和资料都会保留。
2. 进入项目概览，维护多个目录与主路径；支持打开文件夹、复制路径。只保存路径引用，不扫描或改写源码。
3. 在开发日志页记录日期、类型、Markdown 正文与标签，可关联同项目里程碑。
4. 里程碑记录计划日期、状态、说明；完成时记录时间，重新打开时清除完成时间。详情可查看关联日志。
5. 文档按项目与全局平级分类归档，支持 Markdown 编辑/预览、标签及分类筛选。支持 `Ctrl+S` 保存；离开编辑器或关闭窗口有未保存提醒。
6. `Ctrl+K` 打开搜索。支持中文短词、英文、路径和正文，组合项目、类型、分类与标签筛选；多个标签采用 AND。
7. 项目待办支持标题、截止日期和完成状态；勾选完成会记录完成时间，取消完成后清除。待办进入项目活动时间线和搜索，也可删除到回收站。
8. 删除进入回收站，支持恢复与永久删除。项目恢复不会自动恢复原本已删除的子资料。永久删除不触碰磁盘项目目录。
9. 设置页管理分类与标签、查看数据库位置、导出快照或恢复。恢复是整体替换，不是合并。

## 数据字段与关联

完整字段见 `src/main/database/migrations.ts`。

| 实体 | 核心字段 | 关联 |
| --- | --- | --- |
| 项目分组 | UUID、名称、规范化名称 | 一个分组可包含多个项目，删除分组会解除归属 |
| 项目 | UUID、名称、说明、状态、置顶、最近打开时间、可选分组 ID | 最多属于一个分组，拥有多个路径、日志、里程碑和文档 |
| 路径 | UUID、项目 ID、名称、绝对路径、规范化路径、主路径、排序 | 同项目有效路径不可重复；最多一个主路径，至少保留一个路径 |
| 日志 | UUID、项目 ID、标题、Markdown、日期、类型、可选里程碑 ID | 里程碑必须属于同项目 |
| 里程碑 | UUID、项目 ID、标题、Markdown 说明、状态、计划日期、完成时间 | 可关联多条日志 |
| 文档 | UUID、项目 ID、分类 ID、标题、Markdown | 一篇文档属于一个项目和一个分类 |
| 待办 | UUID、项目 ID、标题、截止日期、完成时间 | 属于一个项目，可勾选完成或取消完成 |
| 分类 | UUID、名称、排序 | 全局平级；删除必须将文档迁移到其他分类 |
| 标签 | UUID、名称、规范化名称、颜色 | 四张独立关联表连接项目、日志、里程碑、文档；不会从项目隐式继承 |

业务实体记录创建和更新时间，主要内容支持软删除。时间戳为 UTC，界面显示本地时间；业务日期为 `YYYY-MM-DD`。更新通过 `updated_at` 检查旧版本，拒绝静默覆盖。

## 存储、搜索与备份

- Windows 正式数据位于 `%APPDATA%/Project Hub/data/project-hub.sqlite3`。DevTrail 沿用旧版数据路径，更名后会继续读取已有资料。
- 开发数据隔离在 `%APPDATA%/project-hub-development/data/`。
- 测试用 `PROJECT_HUB_DATA` 隔离到临时目录。设置此变量会改变整个应用数据位置，仅用于开发和测试。
- SQLite 开启 WAL、外键与事务；正文不放 localStorage，不写入项目文件夹。
- 搜索使用 FTS5 trigram；中文短词和标点等回退参数化子串查询。搜索表可重建，不是另一份正文来源。
- 当前实现每次业务写入在同事务中重建索引，保证一致性，适用于个人规模数据；大数据量需后续改为增量索引及分页数据接口。界面列表分页，初次快照仍全量加载。
- 默认每日首次启动在线备份到数据库旁 `backups/`，保留最近 7 份 daily 快照；恢复前快照独立保留，需用户定期整理。
- 手动备份可保存到其他磁盘。恢复先校验版本、SQLite 完整性与外键，再备份当前库、替换并重建索引，异常尝试回滚。
- 备份只包含工具资料，不包含源码目录。不能在应用使用期间仅复制 WAL 主库文件作为可靠备份；请用设置页导出。

## 安全与限制

数据库未加密，依赖操作系统账户权限；不要存储密码或密钥。同盘备份无法防硬盘损坏。Markdown 禁止原始 HTML，不加载远程图片，不打开外部链接。

renderer 禁止 Node 集成，通过隔离 preload 的白名单 IPC 使用主进程服务；主进程校验来源、参数和项目归属。打开目录只接收已登记路径 ID，不接受终端命令。

不提供多人协作、云同步、附件、自动读取 Git、自动扫描目录或 IDE 跳转。第一版窗口尺寸固定初始值，未实现尺寸偏好持久化；实体编辑使用显式保存，没有崩溃恢复草稿。截图已生成但本环境未完成目视检查。

依赖审计：运行时依赖 `npm audit --omit=dev` 为 0 漏洞。完整审计有 6 条 moderate，均由 electron-builder 的 minimatch 间接依赖传递；不强制跨大版本覆盖以免破坏打包 API。发布前应重新评估修复版本（复核日期：2026-12-16）。无已知 high/critical。正式发布前仍需完成真实桌面、离线与安装包验收。
