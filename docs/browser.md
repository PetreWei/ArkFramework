# 7.3 浏览器工作台

在 Windows x64 上运行 `ArkFramework.exe --web`。默认浏览器会打开本地资源目录。此模式直接在 EXE 内运行，不要求游戏、桌面插件、管理员权限或 Node.js。正常桌面安装不带参数时仍进入原工作台。

关卡和干员按名称、编号或 ID 搜索，精确编号排在前面。点击条目查看资料。公开构建提供基础目录和头像，关卡详情取决于可选数据提供程序。配套提供程序允许在游戏未连接时编辑和保存编队。基础构建仅支持标签页草稿及 ID 导入导出。

### 本地战斗

需使用支持战斗接口的提供程序和配套的 7.3 原生插件。第一次打开空白标签页时会读取已连接的原生编队。之后可用「读取原生编队」覆盖当前网页选择，或用「同步到原生」将关卡、队员顺序和练度写入原生编辑器草稿。读取原生编队时一并读取练度，新队员默认精零满级、潜能一。预设关卡请使用原生面板。

在游戏主页等待「主页就绪」，选择关卡和 1–12 名干员，点击「开始本地战斗」。启动使用当前网页快照，无需先同步。状态栏显示排队、启动、战斗和返回进度。点击「结束并返回」后等到「主页就绪」再关闭服务。关闭网页不会结束战斗。若连接中断，请在原生面板核对状态，避免重复启动。

战斗接口使用 GET /api/v1/battle 查询状态。POST 仅接受同源的 application/json 请求，支持 sync、start、end 和 saveSlot。GET /api/v1/training 返回练度限制和五个 Web 编队槽。插件重载后需等页面重新获取实例标识。

## 操作

- 点击左上关卡编号，按名称、编号或 ID 检索。回车打开第一项。可以按主线、活动、剿灭等类型缩小搜索范围。右上角 EN / 简中切换界面，干员、关卡、敌人名称保留原始数据语言。
- 地图支持滚轮和按钮缩放，放大后拖动平移。点击地块锁定坐标，再次点击解除。百分比按钮重置视图。左下角为 A1，对应内部坐标 (0, 0)。地图上方可关闭字母坐标。
- 点击敌人按类型过滤，点击时间轴记录显示对应检查点。虚线只连接检查点，不计算实际寻路。分支路线可能使用独立数据集，因此不绘制分支路径。
- 时间相对各片段起点，波次和片段前延迟另列。橙色为条件出兵。主线与分支为声明数量。单条事件超过 80 个单位时抽样绘制标记，文字数量保持原值。
- 在地图右侧切换「敌人情报」和「编队」，可直接按职业和星级筛选、拖入干员及调整顺序。侧栏与编队页共用同一份草稿，切换关卡不会清空队伍。
- 编队页按职业、星级筛选。点击卡片加入或移除，也可拖到队伍里。拖动队员或依次点选两个位置完成排序。最多 12 人。空位用于追加，不保留间隔。
- 点击队员头像或使用「配置干员」切换编辑对象。调整精英阶段会将等级设到该阶段上限。降低练度会清除未解锁的技能和模组，并限制技能等级。
- 选择槽位后点击「保存编队」，将关卡、队员顺序和所有练度保存在 EXE 目录下的 `web-squad-1.json` 至 `web-squad-5.json`。点击「切换」将选定存档载入当前标签页，未保存的编辑会被替换。切换不会自动同步或开战。
- 刷新同一标签页保留编队和语言。支持导出包含练度及关卡的 JSON v2，也可以导入仅包含干员 ID 的 v1。
- 网页源码位于 src/web/workbench.html、workbench.css 和 workbench.js。CMake 在配置时将这三个文件写入生成的 C++ 文件。发布 EXE 无需额外的前端服务器。


## 独立构建

在仓库根目录运行以下命令。将 CMake 3.22+、Ninja、Zig、Python 3.9+ 放入 PATH。Python 用于生成索引和集成测试。

```powershell
cmake --preset web
cmake --build --preset web
ctest --preset web
cmake --install build/web --component Web --prefix build/web/release
python tools/build_resource_index.py --data ../ArknightsGameData/zh_CN/gamedata --output build/web/release/resource-index.tsv
.\build\web\release\ArkFramework.exe --web
```

Web 组件包含 EXE 与许可证。单独安装时请带上 `--web` 参数。使用完整安装时将索引放在 runtime 目录。开发构建也可读取仓库下 .tools/live-workspace 内的现有索引。图片读取同级或祖先目录下的 ArknightsGameResource/avatar、portrait 和 enemy。更新索引后重启本地服务。

## 运行约定

- 每次启动绑定 127.0.0.1 的随机端口。首次打开时页面从 URL 片段读取随机凭证，移除片段并将凭证保存在当前标签页。不要分享启动地址。在同一标签页刷新即可重新连接。
- 接口位于 /api/v1，使用 Authorization Bearer 认证。只接受当前主机名和同源浏览器请求。GET status 返回目录状态，stages 和 operators 返回 JSON 列表，avatars/{id} 返回 PNG，stages/{id} 由可选模块提供。列表和图片支持 ETag 重验证。
- GET events 使用流式 fetch 读取 SSE。先发送 status，之后每 5 秒发送心跳，检测到索引修改时发送 index-changed。最多同时保留两条事件连接。
- 点击「关闭服务」调用 POST stop。关闭所有标签页后，连接回收且约 60 秒无新请求，宿主会退出。加载的数据提供程序随着宿主释放。
- 需要自定义关卡数据时，在独立构建目录配置 ARK_WEB_PROVIDER_DIR，提供定义 ark_stage_provider 静态库的 CMake 子目录，实现 src/web/provider.h。数据查询可能来自多个线程。提供程序仅接收目录中已验证的 ID。
- HTTP 使用 [cpp-httplib v0.70.0](https://github.com/yhirose/cpp-httplib/tree/1f59c57662156cc07bd7638b68534d90b430dff1)，MIT 许可证随包发布。

## 性能采样

```powershell
python tests/web_host.py build/web/web_host_tests.exe .tools/live-workspace
```

测试宿主复用相同服务，向测试进程返回一次性地址。采样包括首次状态响应、工作集、两秒空闲 CPU、50 次本地状态查询的中位数和第 95 百分位。该测量不包含浏览器内存和页面渲染。
