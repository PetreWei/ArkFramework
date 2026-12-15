# ArkFramework

面向 Windows x64 / Unity IL2CPP 游戏的原生插件框架，以及基于它实现的游戏内伤害统计插件。加载器与伤害统计插件当前适配《明日方舟》PC 客户端（`Arknights.exe`）。

- **通用核心** `ArkFramework.dll`：插件动态加载、卸载与热重载，依赖与命名服务，游戏线程任务队列，原生函数钩子及其安全排空。
- **统一入口** `ArkFramework.exe`：双击打开浏览器工作台。从托盘启动原生加载器。
- **伤害统计** `plugins/damage_meter.dll`：采集战斗伤害事件，按干员和伤害类型统计实际扣血与计算伤害，并导出 CSV。

> 本项目仅供学习与研究。使用第三方工具可能违反游戏的用户协议，由此产生的一切后果由使用者自行承担。

## 8.8 浏览器工作台

双击 `ArkFramework.exe` 在默认浏览器中查询关卡、筛选干员和编辑编队。公开版安装[离线资料](docs/browser.md#离线资料)后可查看地图、敌人和出兵时间轴，编辑练度、技能和模组。配套版另支持命名编队、独立实时统计窗口、历史对比和报告导出。可选原生插件支持同步编队、开始本地战斗和结束返回。参见[独立构建与运行](docs/browser.md)。

关闭标签页后服务保留在 Windows 托盘。完整安装可右键托盘图标，选择「启动原生加载器」。打开「系统」可查看连接、管理插件、筛选和导出日志。构建需要 Node.js 22.12+ 和 npm，运行时仅需浏览器。

8.6 支持多标签页自动切换连接方式和关卡详情缓存。配套版使用 Windows 自带的 SQLite 管理编队槽。关卡资料独立读取，页面导航独立于共享草稿，支持多标签页保存冲突检查、连接恢复与场景超时提示。详见[架构和测试](docs/architecture.md)。游戏最小化时暂停战斗指令，保留最近一次伤害快照，恢复窗口后重新读取状态。发行目录的 `SHA256SUMS` 记录初始安装文件的哈希。更新前请阅读[运行与迁移说明](docs/browser.md#运行与迁移)。

## 插件管理

在「系统」页查看原生连接、插件状态和日志，按需加载、重载或卸载支持的插件。重载前会检查依赖链，按依赖顺序停止与恢复。卸载前等待回调、任务和原生钩子退出。清理失败时保留 DLL。

日志、缓存与导出位于核心运行目录下的 `logs`、`cache` 和 `exports`。切换浏览器页面不会停止采集，卸载伤害统计插件会丢弃本次历史。详见[伤害统计](docs/browser.md#伤害统计)。

## 目录结构

```text
include/ark/            插件 SDK 头文件（plugin.h、battle.h、frame_version.h）
src/core/               核心：插件管理、原生钩子、D3D11 帧分发与入口
src/app/                日常使用的 ArkFramework.exe
src/web/                浏览器服务和 Vue 工作台
src/resources/          本地资源目录和头像解码
src/loader/             共用启动逻辑与开发诊断程序 ArkFrameworkLoader.exe
src/bootstrap/          窗口消息钩子引导 ArkBootstrap.dll（--method window-hook）
plugins/common/         插件共用的 IL2CPP 运行时
plugins/damage_meter/   伤害统计插件
tests/                  单元测试、生命周期与原生钩子测试、测试夹具、D3D11 测试宿主
third_party/            cpp-httplib、MinHook 1.3.4
cmake/                  CMake 的 Zig 工具链文件
docs/plugin-sdk.md      插件开发文档
```

## 构建

需要 CMake 3.22+、Ninja、Node.js 22.12+、npm 和 [Zig 0.15.2](https://ziglang.org/download/)。将工具加入 PATH，Zig 也可以放在 `.tools\zig\ziglang\zig.exe`。生成资源索引需要 Python 3.9+。

### 一键打包

在仓库根目录运行以下命令。

```sh
cmake -P cmake/package.cmake
```

输出目录为 `package/ArkFramework-browser`。打包会构建、运行 CTest、安装、检查只有一个 EXE 并执行 `--check`。资源索引需[单独生成](docs/browser.md#独立构建)，放在发行目录的 `runtime/data` 下。

同级目录还会生成 `ArkFramework-browser.zip` 和 `ArkFramework-browser.zip.sha256`。压缩包只收录发行清单中的文件、清单本身和空的运行目录。打包后会重新读取 ZIP，校验每个文件的 SHA-256。

已有目录、ZIP 或校验文件都会阻止覆盖。再次打包时指定新目录，例如 `cmake "-Doutput=package/ArkFramework-browser-8.8.0-r2" -P cmake/package.cmake`。

### 开发构建

```sh
cmake --preset browser
cmake --build --preset browser
ctest --preset browser
```

开发产物位于 `build/browser/dist`。只构建前端宿主与部分测试可使用 [web 预设](docs/browser.md#独立构建)。

完整构建后可用 `cmake --build --preset browser --target damage_meter` 单独编译伤害统计。构建不会自动备份或部署插件。更新前请备份已安装的 DLL，避免覆盖运行中的核心库。

## 使用

发行目录结构如下，保持文件夹完整即可放在任意位置：

```text
ArkFramework.exe
runtime\ArkFramework.dll
runtime\ArkBootstrap.dll
runtime\plugins\damage_meter.dll
runtime\data\
runtime\config\
runtime\logs\
runtime\cache\
LICENSE
licenses\
```

双击 **ArkFramework.exe** 启动 Web。重复启动复用当前 Windows 会话中的服务。浏览器模式需要本地资源索引，详见[浏览器工作台](docs/browser.md)。

### 迁移旧版数据

关闭旧工作台和游戏，使用空白发行包。在源码目录执行以下命令，将路径换成两份安装的运行目录。

```sh
cmake -Dsource=old/runtime -Dtarget=new/runtime -P cmake/migrate-runtime.cmake
```

迁移保留原文件，逐个核对 SHA-256。编队、设置和草稿进入 `config`，索引进入 `data`，已有的新索引优先。日志、CSV 和试验记录分别进入 `logs`、`exports` 和 `trial-history`。不同内容的同名用户文件会中止迁移，已复制的文件保留。旧插件、缓存和临时命令不会复制。

### 原生加载器

在托盘中选择「启动原生加载器」，或运行 `ArkFramework.exe --loader`。

首次使用时按 Windows 提示授权，保留启动状态窗口，再从鹰角启动器启动游戏。若当前游戏尚未加载框架，需要在入口启动后重新启动游戏一次。状态窗口会显示日志，游戏退出后继续等待下一次启动。插件可在工作台重载，更新核心需要重启游戏。

发布版的插件、日志和设置位于 `runtime` 下。开发构建直接使用产物目录。请使用新的发行目录，并只安装支持无界面帧回调的插件。

### 开发诊断

`ArkFramework.exe --check` 只检查启动文件，不申请提权或启动加载器。返回 0 代表检查通过。以下命令行工具和测试宿主仅随开发构建提供。

```text
ArkFrameworkLoader.exe --watch [--method remote-thread|window-hook] [--timeout-seconds N] [--report file.json]
ArkFrameworkLoader.exe --pid <PID> [...]          # 已运行的进程，主要用于诊断
ArkFrameworkLoader.exe --pid <PID> --diagnose     # 只报告加载器与目标进程的完整性级别
ArkFrameworkLoader.exe --self-test [--method ...] # 在测试宿主中验证加载流程
```

如需 JSON 报告，请在开发加载器命令中指定 `--report <文件路径>`。

## 测试

`ctest --preset browser` 会运行测试，包括以下项目。

- `damage_meter_tests`：事件历史、统计模型与关卡名索引。
- `lifecycle_tests`：使用真实 DLL 的加载、依赖、服务租约、热重载、失败恢复与回调排空。
- `native_hook_tests`：共享钩子链、启用/禁用、跨线程卸载排空与原生返回。

`build\browser\dist\ArkFrameworkHost.exe` 是独立的 D3D11 测试宿主，用回放数据验证帧回调与插件生命周期；以下命令覆盖三种加载方式，均检查帧分发与正常退出：

```powershell
.\build\browser\dist\ArkFrameworkHost.exe --self-test
.\build\browser\dist\ArkFrameworkLoader.exe --self-test --method remote-thread --timeout-seconds 30
.\build\browser\dist\ArkFrameworkLoader.exe --self-test --method window-hook --timeout-seconds 30
.\build\browser\dist\ArkFrameworkLoader.exe --watch --self-test --timeout-seconds 30
```

关窗死锁回归：`.\build\browser\dist\ArkFrameworkHost.exe --close-test`。宿主在首帧已分发后发送 `WM_CLOSE`，并在应用窗口回调中等待框架线程完成退出；退出码 `0` 表示窗口回调未阻塞框架清理。

## 插件开发

见 [插件 SDK](docs/plugin-sdk.md)。

## 第三方组件

- [MinHook](https://github.com/TsudaKageyu/minhook) v1.3.4 — BSD 2-Clause。

第三方许可证全文位于各自目录，并随发布包复制到 `licenses\`。插件生命周期与帧回调的设计参考了 [REFramework](https://github.com/praydog/REFramework)。

## 许可证

- ArkFramework 框架本身 以 [GNU 通用公共许可证 v3.0 或更高版本](LICENSE) 发布，对框架二改需要遵循该协议。
- 插件本身不受上述协议影响。
- 第三方组件保留各自的 MIT / BSD 2-Clause 许可证，均与 GPL-3.0 兼容。
