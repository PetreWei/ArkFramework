# 插件 SDK

插件是放在核心目录 `plugins\` 下的 DLL，使用 `include/ark/plugin.h` 和 `include/ark/frame_version.h`。

```cpp
ARK_EXPORT const ArkPluginInfoV1* ark_plugin_query();
ARK_EXPORT bool ark_plugin_initialize(const ArkPluginApiV1* api);
ARK_EXPORT bool ark_plugin_shutdown();
// 可选：无副作用的卸载预检；返回 false 时整条重载链保持运行。
ARK_EXPORT bool ark_plugin_can_unload(char* reason, size_t capacity);
```

`ArkPluginInfoV1` 声明结构大小、`ARK_ABI_VERSION`、`ARK_FRAME_GUI_VERSION`、名称、版本、作者、标志以及直接依赖的 DLL 文件名。ABI 或 帧接口版本不一致的插件会被拒绝加载。

最小示例：

```cpp
#include <ark/plugin.h>
#include <ark/frame_version.h>

namespace {
const ArkPluginApiV1* host = nullptr;

void frame(void*, const ArkFrameV1*) {}
} // namespace

ARK_EXPORT const ArkPluginInfoV1* ark_plugin_query() {
    static const ArkPluginInfoV1 info{sizeof(ArkPluginInfoV1), ARK_ABI_VERSION, ARK_FRAME_GUI_VERSION,
                                      "Hello", "1.0.0", "Example"};
    return &info;
}

ARK_EXPORT bool ark_plugin_initialize(const ArkPluginApiV1* api) {
    if (!api || api->size < sizeof(ArkPluginApiV1) || api->abi_version != ARK_ABI_VERSION ||
        api->imgui_version != ARK_FRAME_GUI_VERSION) {
        return false;
    }
    host = api;
    return host->on_frame(host->owner, frame, nullptr) != 0;
}

ARK_EXPORT bool ark_plugin_shutdown() {
    host = nullptr;
    return true;
}
```

## 核心职责

核心提供加载、依赖与生命周期、命名服务、帧回调、游戏线程任务队列和原生调用钩子。界面由浏览器宿主提供。

## 依赖与命名服务

- 依赖只能是插件目录中的叶文件名，最多 256 个；宿主先初始化依赖，再初始化消费者。缺失依赖、循环依赖和越界路径会被拒绝。
- 提供方用 `provide_service(owner, name, abi, table, table_size)` 注册同进程函数表；消费者用 `require_service(owner, name, abi, minimum_size)` 获取，并自行检查表的版本、大小与所需函数。
- 服务只能从声明的**直接依赖**获取，间接依赖不会自动授予访问。依赖关系保证提供方不会先于消费者卸载。
- 跨 DLL 只传递 POD、显式长度的缓冲区和函数指针，不传递 STL 容器或插件私有对象的所有权。

进程内的外部宿主可调用核心导出的 `ark_framework_with_service(name, abi, minimum_size, callback, user)`：回调期间持有提供方租约，表和函数指针不得逃逸出回调。返回 `false` 表示服务不可用、核心正在停止或回调抛出异常。

## 生命周期

- 每个 SDK 回调都归属于具体插件实例。卸载时先阻止新的进入、移除回调及尚未执行的任务，再等待正在执行的调用结束。
- 清理成功后才调用 `FreeLibrary` 并删除影子副本。超时或 `ark_plugin_shutdown` 返回 `false` 时保留模块及必要依赖，不强制释放仍可能执行的代码。`shutdown` 被调用时 SDK 回调已经移除，再次 `remove_callback` 返回 `false` 不代表失败。
- “卸载”拒绝仍有消费者的提供方；“重新加载”覆盖所有传递消费者：先整体预检，再按消费者到提供方的顺序停止，按依赖顺序加载新副本。
- `ark_plugin_can_unload` 必须无副作用；拒绝时写入有界、零结尾的原因。`shutdown` 仍需复查可能在预检之后发生变化的状态。
- `ARK_PLUGIN_PROCESS_LIFETIME` 让模块驻留到进程退出，仅供确有其他常驻义务的插件使用；通过宿主创建的原生钩子不需要该标志。
- 重载创建新实例，不迁移私有状态。插件必须在 `shutdown` 中停止并回收自己的线程与外部回调，清理成功后不得再调用 SDK。

## 帧回调与游戏线程

- `on_frame` 在渲染线程执行。帧接口版本固定为 0，`imgui_context` 始终为空。保留的 `on_draw` 字段仅用于维持 ABI 布局，注册时返回 0，不分发绘制事件。

- 游戏主线程 API 不得在渲染回调中直接调用，应使用 `queue_game_task` 排队。核心只持有队列，由插件的原生线程适配器在正确的线程调用 `pump_game_tasks`。

## 原生调用钩子

`create_native_hook / enable_native_hook / remove_native_hook` 允许多个插件安全地共享同一原生目标。

- 仅支持 Windows x64：最多四个整数/指针寄存器参数，返回整数/指针/void；不支持按值浮点/向量参数或栈参数。目标必须是进程常驻代码，不能位于可卸载的 DLL 中。
- 钩子创建时处于禁用状态，返回 ID 与 `original` 网关；只有所属插件能操作该 ID。启用的回调按创建时间从新到旧执行，`original` 继续调用其下方的链，原生目标只执行一次。
- 禁用只跳过本插件的链节；最后一个启用的链节停用时恢复原入口。禁用不等待在途调用。
- 移除会等待已进入的调用结束；超时、在回调中移除自身或跨回调循环等待时返回 `false`，状态保留以便重试。移除成功前必须保留回调状态与 DLL；成功后不得再调用已交还的 `original`。
- 清理顺序：先停止会触发调用的异步来源，再移除钩子，最后销毁业务状态。

## 战斗事件服务

`include/ark/battle.h` 定义由 `damage_meter.dll` 提供的 `ark.battle.events` 服务。消费者声明对 `damage_meter.dll` 的依赖后获取 `ArkBattleEventsApiV1`。

- `read(after, buffer, capacity, status)` 返回序号大于 `after` 的事件，单次最多 4096 条。消费者从序号 0 开始重放当前历史，并保存最后序号以免重复累计。
- 事件种类：`BattleStart`、`Damage`、`Elemental`、`BattleEnd`、`Clock`。`status.partial` 表示中途接入或历史被截断，`status.overrun` 表示读取落后于有界历史（65,536 条）。
- `frame(out)` 返回当前战斗的原生逻辑帧（`BattleController.fixedFrameCnt`）及其所属 `battle`，可在渲染线程调用。调用者应核对 `battle` 与正在展示的数据一致；尚未采集时返回 `false`，不能当作帧号 0。结算后保留最终帧，下一次 `BattleStart` 作废旧值。
- `ArkDamageType` 沿用原生编号：物理 1、法术 2、真实 3、治疗 4、元素 5。`ARK_DAMAGE` 且类型为 5 是元素 HP 伤害；`ARK_ELEMENTAL` 是元素损伤累积，不计入 HP 伤害。治疗、无类型与未知类型不计入四类伤害。
- `game_time` 是原生战斗时间（`BattleController.fixedPlayTime`），中途接入也不会从零计时。

采集器和事件历史属于 `damage_meter.dll`。切换浏览器页面时继续采集，卸载或重载会销毁历史。

`ark.battle.test` 发布接口仅在 `ArkFrameworkHost.exe` 测试宿主中注册，游戏中不可用。

## 共用辅助代码

`plugins/common` 中的代码按需编入插件，不属于核心：

- `il2cpp_exports.h`：解析 `GameAssembly.dll` 导出函数，检查可执行内存。
- `il2cpp_runtime.*`：IL2CPP 反射与托管调用辅助。只在已附加的线程上调用托管方法，持有所需 GC 根，并按**方法声明类型**决定是否拆箱接收者（值类型继承的 `System.Enum` / `System.Object` 方法仍需装箱接收者）。

## 无界面资源查询

C++20 工具可用 CMake 直接链接 `ark_resources`。该静态库位于 `src/resources`，只读取本地资源，无需启动工作台。

```cpp
#include "resource_catalog.h"

ark::resources::ResourceCatalog catalog;
if (catalog.load(root)) {
    const auto *api = catalog.service();
    ArkResourceEntryV1 entry{};
    if (api->character_at(api->context, 0, &entry)) {
        // entry 是调用方拥有的副本
    }
}
```

在发布给读取线程前完成加载。服务指针仅在所属目录对象存活期间有效，切换目录时创建新对象，等待旧读者结束后再释放旧对象。每个实例独立缓存至多 24 张 PNG。浏览器宿主可以按 ID 读取 PNG 原始字节。

### 在独立宿主中检查热重载

使用测试构建中的 `lifecycle_tests.exe --reload-check <可信插件 DLL 的完整路径>`。只对可独立启动、支持测试宿主的插件运行。测试会在当前目录下创建独立的 `reload-check-<PID>`，不复用正在运行的工作台目录。

测试走插件管理器的异步重载队列。每次检查请求序号、结果、旧副本卸载和新副本加载，连续五次后检查关闭时是否卸载。日志保存在该目录的 `logs` 下。此测试不调用游戏帧回调。实机还需要核对原生日志、插件实例和 Web 重连状态。

Web「系统」页支持显式重载已识别的插件。修改磁盘上的 DLL 后请手动重载。
