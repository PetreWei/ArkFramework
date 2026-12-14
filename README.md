# ArkFramework

面向 Windows x64 / Unity IL2CPP 游戏的原生插件框架，以及基于它实现的游戏内伤害统计插件。加载器与伤害统计插件当前适配《明日方舟》PC 客户端（`Arknights.exe`）。

- **通用核心** `ArkFramework.dll`：插件动态加载、卸载与热重载，依赖与命名服务，游戏线程任务队列，共享 Dear ImGui 浮层，原生函数钩子及其安全排空。
- **统一入口** `ArkFramework.exe`：打开游戏工作台或等待游戏启动。不需要脚本、测试宿主或单独启动加载器。
- **伤害统计** `plugins/damage_meter.dll`：采集战斗伤害事件，按干员和伤害类型统计实际扣血与计算伤害，并导出 CSV。

> 本项目仅供学习与研究。使用第三方工具可能违反游戏的用户协议，由此产生的一切后果由使用者自行承担。

## 离线战斗

在本地开发目录双击 **ArkFramework.exe**，选「是」在浏览器打开离线战斗，选「否」继续使用游戏插件工作台。也可以直接运行 `ArkFramework.exe --battle`。离线入口无需启动游戏、提升权限或加载 `local_battle.dll`，不读取账号，不提交战斗结果。

1. 默认载入 1-7 并暂停。搜索关卡编号或 ID，按干员名编队，选择技能，点击「载入关卡并暂停」应用变更。
2. 点击「继续」，等费用足够后选择干员卡和朝向，点击可部署的格子。点击已部署干员可发动技能或撤退。暂停时操作会推进一帧。
3. 切换到其他标签页会暂停，10 分钟无请求后本地服务退出，重新打开即可开始新局。

此模式使用外部 [Universal Engine](https://github.com/ArknightsDevs/Arknights-Universal-Engine) 读取本地地图、路线和波次，处理部署和结算。页面以色块和文字表示战场。只提供普通难度和满练度预设，特殊机关、敌人能力、召唤和技能支持有限。列表按本地文件生成，遇到引擎不支持的关卡可能无法载入。

本地依赖均需自行准备，仓库不分发游戏数据或外部引擎。使用默认安装目录的 Node.js 22.15+（已测 26.12.1）。默认路径相对 ArkFramework 根目录，亦可设置环境变量。

| 依赖 | 默认路径 | 环境变量 |
| --- | --- | --- |
| Universal Engine 源码（已测 95da381） | `../Arknights-Universal-Engine` | `ARK_AUE` |
| 敌人数据库（已测 Arknights-Simulator 8388e30） | `../Arknights-Simulator/data/gamedata/enemy_database.json` | `ARK_ENEMY_DB` |
| 包含 excel 和 levels 的本地数据目录 | `.tools/wave-data/zh_CN/gamedata` | `ARK_GAMEDATA` |

运行 `node tools/battle/check.mjs` 可查看回归测试结果。EXE 也提供静默的 `--battle-check`，成功返回 0。配置 CMake 时加 `-DARK_TEST_OFFLINE_BATTLE=ON` 可加入本地集成测试。

## 功能

**核心**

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

发布目录结构如下，保持文件夹完整即可放在任意位置：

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

双击 **ArkFramework.exe**。已打开的游戏工作台会回到前台，离线测试窗口不参与匹配。使用 Insert 隐藏界面后，请在游戏内再按一次 Insert。

首次使用时按 Windows 提示授权，保留启动状态窗口，再从鹰角启动器启动游戏。若当前游戏尚未加载框架，需要在入口启动后重新启动游戏一次。状态窗口会显示日志，游戏退出后继续等待下一次启动。插件可在工作台重载，更新核心或共享 ImGui 需要重启游戏。

发布版的插件、日志和设置位于 `runtime` 下。开发构建直接使用产物目录。升级旧版时可将自用插件及 `ui-settings.txt` 复制到新运行目录的对应位置。不要用旧版核心覆盖新版本。

### 可选出兵表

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
