# 工作台 8.8

## 运行边界

浏览器通过回环 HTTP 与单实例 EXE 通信。前端状态由 Vue 3、Pinia 和 TypeScript 管理。Vite 从 ui/workbench.ts 加载类型化的页面控制器，catalog、squad、session、preferences 四个 Pinia store 分别管理资料、编队、运行会话和界面偏好。控制器显式导入各自使用的 store，工作台入口监听状态并刷新对应视图。控制器不能反向导入入口。组件只接收用于展示的数据和操作。大目录以浅响应方式保存。基础版在没有可选提供程序时仍可浏览目录。

| 数据 | 所有者 | 持久化与冲突行为 |
|---|---|---|
| 正在编辑的关卡与队伍 | 当前标签页的 catalog 和 squad | 服务端草稿使用 ETag。过期写入返回 412 并暂停自动保存 |
| 当前页面与地图侧栏 | 当前标签页 | sessionStorage，仅在首次读取旧草稿时兼容其中的导航字段 |
| 已保存编队 | 编队仓储 | workspace.db 的 squads 与 extra_squads 表。在 BEGIN IMMEDIATE 事务内比较 expected 快照并提交 |
| 偏好设置 | System | workspace.ini |
| 实时状态 | 原生会话 | 浏览器只显示快照，重连不重放操作 |
| 战斗记录 | 历史仓储 | 本地 JSON 是原始记录，SQLite 提供可重建索引，每页 50 项 |

## 接口与部署

工作台接口见 include/ark/workspace.h。src/web/provider_routes.h 绑定配套版的编队、历史、练度和战斗接口。服务主机管理提供程序的生命周期以及公开版和配套版共用的目录请求。它是源码级 C++ 接口，需与 EXE 一同构建。HTTP 路径仍使用 /api/v1。status 的 workspaceVersion 是提供程序合约版本，独立于插件 ABI 与发行版本。8.8 使用合约版本 5，历史读取增加偏移量和关卡 ID。8.5 至 8.7 使用合约版本 4。metadata 和 detail 读取独立的 WebCatalog。slots 与 saveSquad 操作编队仓储，history 读取历史文件，status 和 edit 访问会话。training 与旧 saveSlot 请求用于兼容既有客户端。可选提供程序不匹配时拒绝启动。共享伤害模型在 include/ark/damage_stats.h。公开发行包不携带私有代码或用户数据。

Web 操作与传输分开。系统状态沿用共享内存，实时业务请求由提供程序适配。只缓存查询。发送操作前在当前标签页记录未确认标记，不保存操作内容。若响应丢失或发送过程中刷新，自动查询只更新状态，不解除操作锁。连接恢复并取得实例标识后，用户核对状态并手动解锁。解锁不发送操作。事件流仅重连读取，不重新执行应用初始化。场景等待超过 30 秒时显示诊断，保留活动会话。回到已确认的空闲主页后才允许恢复编辑。

旧开发目录的迁移仅在有本地迁移标记时执行。新版 EXE 在没有旧服务、加载器和游戏时检查 runtime 是否确实指向 package/ArkFramework-Web/runtime。复制时跳过缓存和临时通信文件，逐文件校验，保留旧目录和备份链接。目标已有不同内容或存在未知链接时停止。普通发行包不携带迁移标记。

## 回归检查

运行 cmake --preset browser、cmake --build --preset browser 和 ctest --preset browser。独立目录夹具验证真实 Windows 目录联接、配置冲突和旧命令隔离。完整构建在相邻关卡数据可用时还运行 workspace_mock。该测试只创建临时运行目录，用模拟响应验证并发保存、损坏文件、响应丢失、请求计数和重连，不加载游戏或 DLL。可运行 `python tests/workspace_mock.py build/web-only/web_host_tests.exe build/web-only --soak`，额外执行 1,000 次状态轮询和 50 次兼容练度接口读取，记录延迟分位数和工作集变化。

## 8.8 统计与存储

- GET /api/v1/history 和 GET /api/v1/history/50 分别读取最近 50 场和更早的 50 场。可加 stage 查询参数按完整 ID 筛选。history-index.db 按文件名、修改时间和大小更新索引，删除文件后下次查询同步清除。原始快照入库，显示时再计算有效计数或估算值。索引不可用时直接读取 JSON。手动替换保留时间和大小的文件后需在服务停止时移走旧索引。
- 原有五槽保留在 squads。第六槽起按需创建 extra_squads，新槽只允许顺序追加，最多 256 个。旧版仍能访问前五槽。两张表共用乐观并发检查和事务。编队名称、标签、备注、收藏只用于工作台。
- 可见的实时页面在已进入本地战斗后向 /api/v1/events 请求 battle=1。共用原有两个流名额，每轮等待约 300 ms 后查询完整只读快照。超过 1.2 秒没有收到同一实例的有效数据时回退到短查询。隐藏、发送操作和离开实时页时停用战斗订阅。操作只通过原有 POST 提交。
- series 为全队每秒伤害，operatorSeries 按干员 ID 存储稀疏时间序列。timeline 每项依次为游戏秒、费用、生命、有效击杀、有效漏怪。负数代表缺失。超过 1800 个时间点、6000 个干员秒桶或 64 个来源后标记 timelineTruncated 并隐藏不完整的个人曲线。历史快照没有新增字段时只显示可用数据。
- 两个源码仓库的本地标签 rollback/web-8.7-verified 对应 1-7 实测基线。公开包不包含配套提供程序、私有插件、历史记录或编队配置。

## 8.7 启动与状态恢复

contract.ts 在写入 Pinia 前一起校验 status、stages 和 operators。HTTP API 和提供程序版本分别检查。任一版本不匹配时显示版本提示。目录计数不符、同一列表中 ID 重复或能力标记矛盾时显示目录异常，停止读取编队、草稿和原生状态。尚未安装索引的空目录仍允许打开工作台。

web_host.py 在 Node.js 可用时将实际响应传给 web_contract.mjs，使用与页面相同的 TypeScript 校验函数。web_transport.mjs 测试异常输入，web_startup.browser.js 验证错误状态和恢复。

stores.ts 创建四个独立的 Pinia store。关卡选择仅访问目录和会话，翻译仅读取语言偏好。跨领域控制器直接导入需要的 store。规则测试也分别创建四个状态对象，避免不同领域的同名字段意外互相覆盖。

startup.ts 并行读取可用的目录和编队槽。筛选信息只允许补充分类、分区、名称、难度和预设标记。练度格式不合法时保留基础索引。单独的编队槽读取失败不影响练度。资料、槽位或草稿请求返回 401 或 403 时中止启动并提示会话过期。恢复原生编队前先检查已有选关和草稿，忽略缺少有效关卡的快照。

tests/web_startup.browser.js 在隔离的中文预览中模拟目录不可用和会话失效。tests/web_tabs.browser.js 检查每个关卡最多请求一次，并验证第三个标签页能从轮询恢复到事件流。

## 8.7 图片与目录缓存

每个标签页最多并行请求两张图片。相同路径共享请求。翻页后跳过已脱离页面的排队目标。缓存按最近使用顺序淘汰，最多保留 110 张或 16 MiB 的 Blob，先达到任一上限就释放最久未使用的对象 URL。这是压缩图片缓存的预算，浏览器解码、绘制和仍在显示的图片另占内存。

关卡列表、干员列表和离线目录在服务启动时生成 ETag。其余动态响应仍按内容计算。用真实目录运行 tests/web_host.py 可测量条件请求的 p50 和 p95。tests/web_images.browser.js 需要含立绘的独立中文预览，测试快速翻页时跳过请求和再次访问时复用缓存。

## 8.7 离线目录

status.catalog 表示可获取资料，status.details 沿用旧接口含义，表示配套提供程序可用。公开版只读取索引旁的 catalog-v1。启动时加载 metadata.json，按索引中的关卡 ID 读取单张地图，分别限制为 8 MiB 和 1 MiB。前端通过相同的 catalog、stages 接口和缓存读取两种来源，只有配套版会请求编队槽与实时状态。公开版的本地编辑沿用草稿机制。

公开版 CTest 的 offline_catalog 使用临时数据验证敌人属性继承、条件分支、缓存和文件大小限制。完整资料测试可在隔离运行目录上用 tests/web_host.py 传入 web_host_tests.exe 与该目录的绝对路径进行。浏览器测试在独立中文预览页面依次运行 tests/web_intel.browser.js 和 tests/web_offline.browser.js。

## 8.6 通信与缓存

Web Host 的五个工作线程中最多两个处理 SSE。GET /api/v1/events?fallback=1 在没有空闲流时返回禁止缓存的 JSON 心跳，包含 changed 标记。客户端五秒后重新协商。旧客户端使用 /api/v1/events，超限仍返回 429。流超过十五秒无完整帧时客户端取消读取，重连退避上限为八秒。401 或 403 结束本次监听。

可见页面使用单个定时器，在请求结束后安排下一次查询。切回页面时刷新，隐藏时清除计时器。事件流保持服务连接。关卡详情按 id 在页内合并并发读取，最多缓存八项，每项不超过 512 Ki 个 UTF-16 码元，失败响应不缓存。编队槽、历史和会话快照不进入此缓存。

## 8.5 存储边界

配套提供程序从系统目录加载 winsqlite3.dll，无需安装数据库服务。首次读取槽位时，在同一个事务内导入五个旧文件并设置 application_id 与 user_version。迁移中断将回滚。后续只读写数据库，旧文件保留供降级。损坏的 JSON 槽位会被标记为不可覆盖，超限文件或 I/O 错误使整个导入失败。无法打开数据库仅停用槽位，目录与练度不依赖数据库。

GET /api/v1/catalog 按 ETag 缓存资料，GET /api/v1/squads 禁止缓存。历史仓储读取 trial-history，跳过损坏记录，按文件名倒序分页。基础版不链接配套提供程序。

## 回归与回滚

在隔离的中文测试宿主中，准备第 1 槽风笛编队及相同草稿，并留空第 2 槽。以 0-1 为初始关卡，只保留一个标签页。先运行 tests/web_tabs.browser.js 验证三标签页连接和重复选关，再运行 tests/web_storage.browser.js 验证迁移、刷新和存储故障。再依次运行 tests/web_analysis.browser.js、tests/web_draft.browser.js 和 tests/web_session.browser.js。再切回关卡页运行 tests/web_intel.browser.js。前两项共用测试编队，第三项模拟同步请求未确认。请勿使用日常工作台目录作为测试目录。

8.3.0 的主仓库和可选提供程序仓库分别保留本地标签 `rollback/web-8.3.0`。回滚构建时使用同一版本的两份源码。草稿保持版本 1，8.4 不再写入 mode 与 panel，旧版缺少这两个字段时使用默认界面。回滚到 8.3 时旧版只读取旧 JSON，不会读取 8.5 起写入的 SQLite 槽位。请在新版先导出要带回的编队。此次调整不改变原生插件 ABI。
