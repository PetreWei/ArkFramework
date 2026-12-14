# 6.8 本地浏览器预览

在 Windows x64 上运行 `ArkFramework.exe --web`。默认浏览器会打开本地资源目录。此模式直接在 EXE 内运行，不要求游戏、桌面插件、管理员权限或 Node.js。正常桌面安装不带参数时仍进入原工作台。

关卡和干员按名称、编号或 ID 搜索，精确编号排在前面。点击条目查看资料。公开构建提供基础目录和头像，关卡详情取决于可选数据提供程序。页面只读，不与运行中的游戏会话同步。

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

Web 组件包含 EXE 与许可证。单独安装时请带上 `--web` 参数。使用完整安装时将索引放在 runtime 目录。开发构建也可读取仓库下 .tools/live-workspace 内的现有索引。可选头像目录为同级或祖先目录下的 ArknightsGameResource/avatar。更新索引后重启本地服务。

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
