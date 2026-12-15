# ArkFramework

面向 Windows x64 / Unity IL2CPP 游戏的原生插件框架，以及基于它实现的游戏内伤害统计插件。加载器与伤害统计插件当前适配《明日方舟》PC 客户端（`Arknights.exe`）。

- **通用核心** `ArkFramework.dll`：插件动态加载、卸载与热重载，依赖与命名服务，游戏线程任务队列，共享 Dear ImGui 浮层，原生函数钩子及其安全排空。
- **统一入口** `ArkFramework.exe`：双击打开浏览器工作台。完整安装保留 `--desktop` 参数，用于原生加载器。
- **伤害统计** `plugins/damage_meter.dll`：采集战斗伤害事件，按干员和伤害类型统计实际扣血与计算伤害，并导出 CSV。

> 本项目仅供学习与研究。使用第三方工具可能违反游戏的用户协议，由此产生的一切后果由使用者自行承担。

## 8.0 浏览器工作台

双击 `ArkFramework.exe` 在默认浏览器中查询关卡、筛选干员和编辑编队。配套版本支持练度、技能、模组、五个本地编队槽和实时伤害统计。可选原生插件支持同步编队、开始本地战斗和结束返回。地图和出兵时间轴需要本地关卡详情提供程序。参见[独立构建与运行](docs/browser.md)。

关闭标签页后服务保留在 Windows 托盘。完整安装可右键托盘图标，选择「启动原生加载器」。打开「系统」可查看连接、管理插件、筛选和导出日志。构建需要 Node.js 22.12+ 和 npm，运行时仅需浏览器。

## 功能

**桌面模式（`--desktop`）**

- `Insert` 统一显示或隐藏插件管理器及全部插件页面。隐藏时保留页面状态，后台采集与任务继续运行。
- 默认在独立的「ArkFramework 插件工作台」中显示插件，优先使用副屏。点击关闭按钮会最小化，可从任务栏恢复。
- 宽窗口左侧放置管理器和本地战斗入口。点击「侧栏」可将二者收入顶部标签。窗口变窄时会自动切换为标签，放大后恢复。
- 工作台默认绘制青绿色光标，方便在游戏隐藏系统指针时操作。若看到双光标，可在顶部点击「光标」关闭，窗口过窄时先拉宽窗口。
- 打开作战等页面后，空间足够时会在下方同时显示伤害统计。拖动分隔线调整高度，双击恢复默认。点击「固定统计」可让统计表回到标签栏。这些选择在本次会话内重载布局时保留。
- 如需游戏内浮层，可在「设置」取消「所有插件使用独立窗口」。此选择会保存到 `ui-settings.txt`，已有的显示模式会保留。升级时请同时更新 `ArkFramework.dll` 和 `ArkImGui.dll`。
- 工作台跟随游戏渲染帧更新。若游戏最小化或在后台停止渲染，工作台也会暂停刷新。建议双屏时保持游戏窗口可见。
- 「插件」页顶部固定搜索栏，支持按名称、文件名或错误信息搜索。可只看异常、复制错误信息，也可扫描目录、加载、卸载和重新加载插件。版本不兼容时会列出插件和宿主各自的 SDK 或 ImGui 版本号。
- 「日志」页可按级别和关键词筛选最近 256 条记录、跟随最新记录或复制筛选结果。分享日志前请检查其中的本地路径和其他个人信息。
- 工作台布局由 `plugins/workspace.dll` 提供。框架运行期间会自动重载更新后的布局。布局插件暂时不可用时，管理器和各插件仍能独立绘制。
- 依赖链整体预检、按依赖顺序停止与恢复；提供方仍有消费者时拒绝单独卸载。
- 卸载前排空回调、任务、当前 ImGui 帧与原生钩子调用；超时或清理失败时保留 DLL，不强制释放仍在执行的代码。
- 「设置」页可调整 UI 缩放（50%–200%），只影响插件界面。界面缩放和「跟随最新」保存在核心目录下的 `ui-settings.txt` 中。文件缺失或无效时使用默认值。其他插件的自动重载默认关闭，可在「设置」中按会话开启。
- 日志、缓存与导出均位于核心所在目录下的 `logs`、`cache`、`exports`。

**伤害统计**

- 观察原生 `BattleLogger.LogModifier` / `LogEpModifier`，分别记录计算伤害（`finalDelta`）与实际扣血（`realDelta`）。
- 按干员分组，展开显示物理、法术、真实、元素四类 HP 伤害；元素损伤累积单独记录，不计入 HP 伤害。
- 默认按实际扣血降序排列，可切换到计算伤害排序。CSV 始终按实际扣血降序导出。「展开明细」可批量展开或收起伤害类型，也可单独展开某一行。
- 「DPS」开关控制干员 DPS 列和宽窗口中的全队 DPS。两者均按实际扣血除以本次已统计的游戏时间计算。
- 按名称或 ID 筛选干员，悬停查看完整标识。筛选只改变可见行，伤害占比仍以全队实际扣血为分母，汇总和 CSV 导出范围保持不变。窄窗口可横向滚动查看各列。
- 显示关卡名、游戏时间与原生逻辑帧；角色、召唤物和关卡名称从游戏数据解析，失败时保留原始 ID。
- 战斗结束自动导出 `exports\damage-<pid>-<battle>.csv`，也可手动导出。
- 关闭窗口不停止采集；卸载插件会结束采集并丢弃本次历史，中途接入的战斗会标记为不完整。

## 目录结构

```text
include/ark/            插件 SDK 头文件（plugin.h、battle.h、imgui_config.h）
src/core/               核心：插件管理、原生钩子、D3D11 浮层与入口
src/app/                日常使用的 ArkFramework.exe
src/loader/             共用启动逻辑与开发诊断程序 ArkFrameworkLoader.exe
src/bootstrap/          窗口消息钩子引导 ArkBootstrap.dll（--method window-hook）
plugins/common/         插件共用的 IL2CPP 运行时、Unity 输入适配与窗口布局
plugins/damage_meter/   伤害统计插件
plugins/workspace/      可单独重载的工作台布局和页面导航
tests/                  单元测试、生命周期与原生钩子测试、测试夹具、D3D11 测试宿主
third_party/            Dear ImGui 1.91.9b、MinHook 1.3.4
cmake/                  CMake 的 Zig 工具链文件
docs/plugin-sdk.md      插件开发文档
```

## 构建

需要 [Zig 0.15.2](https://ziglang.org/download/)（作为 C/C++ 编译器），放在 `PATH` 中或 `.tools\zig\ziglang\zig.exe`。

```powershell
.\build.ps1                 # 运行测试并构建全部组件到 dist\
.\build.ps1 -Target Tests   # 仅构建并运行自动测试
.\build.ps1 -Target Plugin  # 仅重编插件（需先完成一次完整构建）
.\build.ps1 -Target Workspace  # 仅更新工作台布局，保留伤害统计和其他插件
.\build.ps1 -Release        # 无调试信息的发布构建，中间文件位于 build\release
.\package.ps1               # 发布构建 + 全部测试，生成 package\ArkFramework
```

核心运行中时 `ArkFramework.dll` 与 `ArkImGui.dll` 无法覆盖，可用 `-DistDirectory <目录>` 构建到其他目录；插件可直接覆盖后热重载。

开发时先完整构建一次，再从该目录启动。修改布局后运行 `.\build.ps1 -Target Workspace`，自定义目录需追加原来的 `-DistDirectory` 参数。脚本在插件目录外完成链接后替换文件，保留上一份 `plugins/workspace.dll.bak`。在独立窗口可见时，日志出现 `Workspace layout active` 表示新布局已开始绘制。重新加载布局会重建页面导航，不会主动重载伤害统计。升级旧版核心或更新共享 ImGui 库仍需重启一次游戏。

也可使用 CMake 3.22+ 与 Ninja。`cmake/zig-toolchain.cmake` 使用 Zig 自带的 Clang（`x86_64-windows-gnu`），该配置已验证可构建并通过全部 CTest；MSVC 尚未验证。

```powershell
cmake -S . -B build-cmake -G Ninja -DCMAKE_BUILD_TYPE=Release --toolchain cmake/zig-toolchain.cmake
cmake --build build-cmake
ctest --test-dir build-cmake --output-on-failure
cmake --install build-cmake --prefix package/ArkFramework
```

## 使用

需要纯 Web 版时，请在新的构建目录配置 `-DARK_BROWSER_ONLY=ON`，并安装到空目录。该版本省去 `ArkImGui.dll` 和 `plugins/workspace.dll`，只加载兼容无界面帧回调的插件。详见[纯 Web 版](docs/browser.md#纯-web-版)。

默认兼容版发布目录结构如下，保持文件夹完整即可放在任意位置：

```text
ArkFramework.exe
runtime\ArkFramework.dll
runtime\ArkImGui.dll
runtime\ArkBootstrap.dll
runtime\plugins\damage_meter.dll
runtime\plugins\workspace.dll
LICENSE
licenses\
```

双击 **ArkFramework.exe** 启动 Web。重复启动复用当前 Windows 会话中的服务。浏览器模式需要本地资源索引，详见[浏览器工作台](docs/browser.md)。

### 旧桌面模式

运行 `ArkFramework.exe --desktop`。已打开的游戏工作台会回到前台。使用 Insert 隐藏界面后，请在游戏内再按一次 Insert。

首次使用时按 Windows 提示授权，保留启动状态窗口，再从鹰角启动器启动游戏。若当前游戏尚未加载框架，需要在入口启动后重新启动游戏一次。状态窗口会显示日志，游戏退出后继续等待下一次启动。插件可在工作台重载，更新核心或共享 ImGui 需要重启游戏。

发布版的插件、日志和设置位于 `runtime` 下。开发构建直接使用产物目录。升级旧版时可将自用插件及 `ui-settings.txt` 复制到新运行目录的对应位置。不要用旧版核心覆盖新版本。

### 桌面模式可选出兵表

在运行目录中放入本地生成的 `waves.tsv` 后，重新加载工作台布局。点击顶部「出兵表」，输入编号、名称或完整关卡 ID，在下拉框中区分普通、突袭等同编号条目。鼠标悬停敌人名称可查看 ID。

点击「定位战斗」可查看伤害统计记录的当前战斗或最近结束的战斗。需要工作台布局 1.2.0 和 Damage Meter 1.1.0 或更新版本。完整关卡 ID 优先，多个难度共用一个关卡文件时需在下拉框选择。点击「清空」返回完整目录。旧索引仍可按关卡 ID 定位，按资源路径定位需要重新生成索引。

表格按关卡文件的波次、片段和指令顺序排列，延迟从各自片段开始计算。仅汇总主波次中的 `SPAWN` 指令，星号表示条件出兵。分支、随机选择、召唤和客户端版本差异都可能导致实战数量不同。查阅不会选择关卡或发起战斗。

开发者可用 Python 3.9 以上版本从 [ArknightsGameData](https://github.com/Kengxxiao/ArknightsGameData) 的本地副本生成索引。下面以发布版目录为例。日常查阅无需 Python 或网络，发布包不附带游戏数据。

```text
python tools/index_waves.py <ArknightsGameData目录>/zh_CN/gamedata package/ArkFramework/runtime/waves.tsv
```

### 开发诊断

`ArkFramework.exe --check` 只检查启动文件和桌面会话，不申请提权或启动加载器。返回 0 代表检查通过。以下命令行工具和测试宿主仅随开发构建提供。

```text
ArkFrameworkLoader.exe --watch [--method remote-thread|window-hook] [--timeout-seconds N] [--report file.json]
ArkFrameworkLoader.exe --pid <PID> [...]          # 已运行的进程，主要用于诊断
ArkFrameworkLoader.exe --pid <PID> --diagnose     # 只报告加载器与目标进程的完整性级别
ArkFrameworkLoader.exe --self-test [--method ...] # 在测试宿主中验证加载流程
```

开发时可使用 `load-game.ps1` 包装上述命令，并在 `.tools\` 下生成 JSON 报告：

```powershell
.\load-game.ps1 -Watch -Method remote-thread -TimeoutSeconds 120 -ElevateIfRequired
```

## 测试

`build.ps1` 会构建并运行：

- `damage_meter_tests`：事件历史、统计模型与关卡名索引。
- `lifecycle_tests`：使用真实 DLL 的加载、依赖、服务租约、热重载、失败恢复与回调排空。
- `native_hook_tests`：共享钩子链、启用/禁用、跨线程卸载排空与原生返回。

`dist\ArkFrameworkHost.exe` 是独立的 D3D11 测试宿主，用回放数据验证浮层绘制与插件生命周期；以下命令覆盖三种加载方式，均检查实际绘制与正常退出：

```powershell
.\dist\ArkFrameworkHost.exe --self-test
.\dist\ArkFrameworkLoader.exe --self-test --method remote-thread --timeout-seconds 30
.\dist\ArkFrameworkLoader.exe --self-test --method window-hook --timeout-seconds 30
.\dist\ArkFrameworkLoader.exe --watch --self-test --timeout-seconds 30
```

关窗死锁回归：`.\dist\ArkFrameworkHost.exe --close-test`。宿主在浮层已绘制后发送 `WM_CLOSE`，并在应用窗口回调中等待框架线程完成退出；退出码 `0` 表示窗口回调未阻塞框架清理。

## 插件开发

见 [插件 SDK](docs/plugin-sdk.md)。

## 第三方组件

- [Dear ImGui](https://github.com/ocornut/imgui) v1.91.9b — MIT。DX11 后端改为运行时从 System32 加载 `D3DCompile`，并支持 `FramebufferScale` 缩放；Win32 后端按同一比例换算坐标。
- [MinHook](https://github.com/TsudaKageyu/minhook) v1.3.4 — BSD 2-Clause。

第三方许可证全文位于各自目录，并随发布包复制到 `licenses\`。插件生命周期与绘制回调的设计参考了 [REFramework](https://github.com/praydog/REFramework)。

## 许可证

- ArkFramework 框架本身 以 [GNU 通用公共许可证 v3.0 或更高版本](LICENSE) 发布，对框架二改需要遵循该协议。
- 插件本身不受上述协议影响。
- 第三方组件保留各自的 MIT / BSD 2-Clause 许可证，二者均与 GPL-3.0 兼容。
