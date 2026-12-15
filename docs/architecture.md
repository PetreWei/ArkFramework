# 工作台 8.3

## 运行边界

浏览器通过回环 HTTP 与单实例 EXE 通信。前端状态由 Vue 3、Pinia 和 TypeScript 管理。Vite 从 ui/workbench.ts 加载类型化的页面控制器，所有页面通过 ws 访问同一个 store。组件只接收用于展示的数据和操作。大目录以浅响应方式保存。基础版在没有可选提供程序时仍可浏览目录。

| 数据 | 所有者 | 持久化与冲突行为 |
|---|---|---|
| 正在编辑的关卡与队伍 | 当前标签页的 workspace | 服务端草稿使用 ETag。过期写入返回 412 并暂停自动保存 |
| 已保存编队 | 编队仓储 | 每槽比较 expected 快照，独占写锁和同目录原子替换 |
| 偏好设置 | System | workspace.ini |
| 实时状态 | 原生会话 | 浏览器只显示快照，重连不重放操作 |
| 战斗记录 | 历史仓储 | 保留本地记录，读取最近 50 项 |

## 接口与部署

工作台接口见 include/ark/workspace.h。它是源码级 C++ 接口，需与 EXE 一同构建。HTTP 路径仍使用 /api/v1。status 的 workspaceVersion 是提供程序合约版本，独立于插件 ABI 与发行版本。可选提供程序不匹配时拒绝启动。共享伤害模型在 include/ark/damage_stats.h。公开发行包不携带私有代码或用户数据。

Web 操作与传输分开。系统状态沿用共享内存，实时业务请求由提供程序适配。只缓存查询。操作响应丢失时显示结果未确认，刷新状态，禁止自动重发。事件流仅重连读取，不重新执行应用初始化。场景等待超过 30 秒时显示诊断，保留活动会话。回到已确认的空闲主页后才允许恢复编辑。

旧开发目录的迁移仅在有本地迁移标记时执行。新版 EXE 在没有旧服务、加载器和游戏时检查 runtime 是否确实指向 package/ArkFramework-Web/runtime。复制时跳过缓存和临时通信文件，逐文件校验，保留旧目录和备份链接。目标已有不同内容或存在未知链接时停止。普通发行包不携带迁移标记。

## 回归检查

运行 cmake --preset browser、cmake --build --preset browser 和 ctest --preset browser。独立目录夹具验证真实 Windows 目录联接、配置冲突和旧命令隔离。完整构建在相邻关卡数据可用时还运行 workspace_mock。该测试只创建临时运行目录，用模拟响应验证并发保存、损坏文件、响应丢失、请求计数和重连，不加载游戏或 DLL。可运行 `python tests/workspace_mock.py build/web-only/web_host_tests.exe build/web-only --soak`，额外执行 1,000 次状态轮询和 50 次目录读取，记录工作集变化。
