// Plugin manager window and overlay UI scaling.

#include <algorithm>
#include <iterator>

#include <imgui.h>
#include <imgui_internal.h>

#include "overlay.h"
#include "plugin_support.h"

namespace ark::core {
namespace {

// Indexed by the "UI 缩放" combo; keep both lists in sync.
constexpr float kUiScales[] = {.5f, .75f, 1.f, 1.25f, 1.5f, 1.75f, 2.f};
constexpr char kUiScaleLabels[] = "50%\0"
                                  "75%\0"
                                  "100%\0"
                                  "125%\0"
                                  "150%\0"
                                  "175%\0"
                                  "200%\0";
static_assert(std::size(kUiScales) == UiPreferences::kScaleCount);

} // namespace

void Overlay::apply_ui_scale() {
    ImGuiIO& io = ImGui::GetIO();
    const float scale = kUiScales[preferences_.scale];
    if (io.DisplayFramebufferScale.x == scale) {
        return;
    }
    // Do not move an active mouse gesture between coordinate systems.
    for (bool down : io.MouseDown) {
        if (down) {
            return;
        }
    }

    // Queued and remembered positions are in the old logical space; rescale
    // them so the next frame sees a consistent pointer.
    const float ratio = io.DisplayFramebufferScale.x / scale;
    auto remap = [ratio](ImVec2& point) {
        if (ImGui::IsMousePosValid(&point)) {
            point.x *= ratio;
            point.y *= ratio;
        }
    };
    remap(io.MousePos);
    remap(io.MousePosPrev);
    for (ImVec2& point : io.MouseClickedPos) {
        remap(point);
    }
    ImGuiContext& context = *ImGui::GetCurrentContext();
    remap(context.MouseLastValidPos);
    for (ImGuiInputEvent& event : context.InputEventsQueue) {
        if (event.Type != ImGuiInputEventType_MousePos) {
            continue;
        }
        ImVec2 point{event.MousePos.PosX, event.MousePos.PosY};
        remap(point);
        event.MousePos.PosX = point.x;
        event.MousePos.PosY = point.y;
    }
    io.DisplayFramebufferScale = {scale, scale};
}

namespace {

constexpr ImVec4 kAccent{.38f, .84f, .81f, 1.f};
constexpr ImVec4 kWarning{1.f, .68f, .43f, 1.f};

const char* state_label(PluginState state) {
    switch (state) {
    case PluginState::Active:
        return "运行中";
    case PluginState::Loading:
        return "加载中";
    case PluginState::Stopping:
        return "停止中";
    case PluginState::Unloaded:
        return "已卸载";
    default:
        return "加载失败";
    }
}

bool matches(const std::string& value, const char* filter) {
    return !*filter || ImStristr(value.c_str(), nullptr, filter, nullptr) != nullptr;
}

} // namespace

void Overlay::draw_manager() {
    if (!menu_visible_) {
        return;
    }
    const auto display = ImGui::GetIO().DisplaySize;
    const ImVec2 limit{(std::max)(1.f, display.x - 32), (std::max)(1.f, display.y - 32)};
    ImGui::SetNextWindowPos({18, 18}, ImGuiCond_FirstUseEver);
    ImGui::SetNextWindowSize({460, 340}, ImGuiCond_FirstUseEver);
    ImGui::SetNextWindowSizeConstraints({(std::min)(340.f, limit.x), (std::min)(210.f, limit.y)},
                                        limit);
    // Keep the theme local to the manager. Plugins share this ImGui context.
    ImGui::PushStyleColor(ImGuiCol_WindowBg, ImVec4{.065f, .085f, .11f, .97f});
    ImGui::PushStyleColor(ImGuiCol_TitleBgActive, ImVec4{.10f, .21f, .25f, 1.f});
    ImGui::PushStyleColor(ImGuiCol_TabSelected, ImVec4{.12f, .35f, .37f, 1.f});
    ImGui::PushStyleColor(ImGuiCol_CheckMark, kAccent);
    ImGui::PushStyleVar(ImGuiStyleVar_WindowPadding, ImVec2{14, 12});
    ImGui::PushStyleVar(ImGuiStyleVar_FramePadding, ImVec2{8, 5});
    ImGui::PushStyleVar(ImGuiStyleVar_ItemSpacing, ImVec2{8, 7});
    if (ImGui::Begin("ArkFramework 插件管理器", &menu_visible_)) {
        if (plugins_.test_host()) {
            ImGui::TextColored(kWarning, "测试宿主   /   离线回放");
        }
        if (ImGui::BeginTabBar("##manager")) {
            if (ImGui::BeginTabItem("插件")) {
                draw_plugin_list();
                ImGui::EndTabItem();
            }
            if (ImGui::BeginTabItem("日志")) {
                draw_logs();
                ImGui::EndTabItem();
            }
            if (ImGui::BeginTabItem("设置")) {
                bool desktop = preferences_.desktop;
                if (ImGui::Checkbox("所有插件使用独立窗口", &desktop)) {
                    set_desktop(desktop);
                }
                ImGui::TextDisabled("关闭工作台会最小化，取消勾选可返回游戏内。");
                ImGui::Separator();
                ImGui::SetNextItemWidth(110);
                bool changed = ImGui::Combo("界面缩放", &preferences_.scale, kUiScaleLabels);
                ImGui::SameLine();
                if (ImGui::Button("恢复默认")) {
                    preferences_.scale = UiPreferences::kDefaultScale;
                    changed = true;
                }
                if (changed) {
                    plugins_.preferences().update(preferences_);
                }
                bool reload = plugins_.auto_reload.load();
                ImGui::TextWrapped("工作台布局更新后自动重载。");
                if (ImGui::Checkbox("其他插件更新时也热重载", &reload)) {
                    plugins_.auto_reload = reload;
                }
                ImGui::TextDisabled("其他插件的设置仅本次有效");
                ImGui::Separator();
                ImGui::TextDisabled("Insert   显示或隐藏全部插件界面");
                ImGui::EndTabItem();
            }
            ImGui::EndTabBar();
        }
    }
    ImGui::End();
    ImGui::PopStyleVar(3);
    ImGui::PopStyleColor(4);
}

void Overlay::draw_plugin_list() {
    const auto views = plugins_.views();
    const auto notice = plugins_.reload_notice();
    const bool pending = notice.state == ReloadNotice::State::Pending;
    int active = 0;
    int errors = 0;
    for (const auto& view : views) {
        active += view.active;
        errors += !view.error.empty();
    }
    ImGui::TextColored(kAccent, "运行中 %d / %d", active, static_cast<int>(views.size()));
    ImGui::SameLine();
    if (errors) ImGui::TextColored(kWarning, "异常 %d", errors);
    else ImGui::TextDisabled("无异常");
    ImGui::SameLine();
    ImGui::BeginDisabled(pending);
    if (ImGui::SmallButton("扫描目录")) {
        plugins_.request("scan", "");
    }
    ImGui::EndDisabled();
    if (notice.state != ReloadNotice::State::None) {
        const bool failed = notice.state == ReloadNotice::State::Failed;
        ImGui::PushStyleColor(ImGuiCol_Text, failed ? kWarning : kAccent);
        ImGui::TextWrapped("#%llu  %s  %s", static_cast<unsigned long long>(notice.serial),
                           pending ? "正在重新加载" : failed ? "重载失败，请查看日志" : "已重新加载",
                           notice.file.c_str());
        ImGui::PopStyleColor();
    }
    ImGui::SetNextItemWidth((std::max)(90.f, ImGui::GetContentRegionAvail().x - 95));
    const bool edited = ImGui::InputTextWithHint("##plugins", "名称、文件名或错误信息",
                                                plugin_filter_, sizeof(plugin_filter_));
    ImGui::SameLine();
    const bool toggled = ImGui::Checkbox("仅异常", &errors_only_);
    if (ImGui::BeginChild("##plugin_list")) {
        if (edited || toggled) ImGui::SetScrollY(0);
        bool found = false;
        for (const auto& view : views) {
            if ((errors_only_ && view.error.empty()) ||
                (!matches(view.name, plugin_filter_) && !matches(view.file, plugin_filter_) &&
                 !matches(view.error, plugin_filter_))) {
                continue;
            }
            draw_plugin_entry(view, pending);
            found = true;
        }
        if (!found) {
            ImGui::TextDisabled("%s", views.empty() ? "尚无插件，请扫描目录" :
                errors_only_ && !errors ? "所有插件均无报错" : "没有匹配的插件");
            if ((*plugin_filter_ || errors_only_) && ImGui::SmallButton("清除筛选")) {
                plugin_filter_[0] = 0;
                errors_only_ = false;
            }
        }
    }
    ImGui::EndChild();
}

void Overlay::draw_logs() {
    const bool updated = plugins_.refresh_logs(log_snapshot_);
    ImGui::SetNextItemWidth(115);
    const bool level_changed = ImGui::Combo("##level", &log_filter_level_,
                                            "全部级别\0警告及错误\0仅错误\0");
    ImGui::SameLine();
    ImGui::SetNextItemWidth(-1);
    const bool edited = ImGui::InputTextWithHint("##logs", "筛选日志内容", log_filter_,
                                                  sizeof(log_filter_));
    const bool toggled = ImGui::Checkbox("跟随最新", &preferences_.follow_logs);
    if (toggled) {
        plugins_.preferences().update(preferences_);
    }
    ImGui::SameLine();
    const bool copy = ImGui::SmallButton("复制筛选结果");
    std::string output;
    if (ImGui::BeginChild("##lines")) {
        bool found = false;
        ImGui::PushTextWrapPos(0);
        for (const auto& [level, line] : log_snapshot_.lines) {
            if ((log_filter_level_ == 1 && level < plugin_detail::kLogWarning) ||
                (log_filter_level_ == 2 && level != plugin_detail::kLogError) ||
                !matches(line, log_filter_)) {
                continue;
            }
            const bool highlight = level == plugin_detail::kLogError ||
                                   level == plugin_detail::kLogWarning;
            if (highlight) {
                ImGui::PushStyleColor(ImGuiCol_Text, level == plugin_detail::kLogError
                                                        ? ImVec4{1.f, .48f, .45f, 1.f}
                                                        : kWarning);
            }
            ImGui::TextUnformatted(line.c_str());
            if (highlight) {
                ImGui::PopStyleColor();
            }
            found = true;
            if (copy) {
                output += line;
                output += '\n';
            }
        }
        ImGui::PopTextWrapPos();
        if (!found) {
            ImGui::TextDisabled("没有匹配的日志");
        } else if (preferences_.follow_logs &&
                   (updated || edited || toggled || level_changed || ImGui::IsWindowAppearing())) {
            ImGui::SetScrollHereY(1.f);
        }
    }
    ImGui::EndChild();
    if (!output.empty()) {
        ImGui::SetClipboardText(output.c_str());
    }
}

void Overlay::draw_plugin_entry(const PluginView& plugin, bool pending) {
    ImGui::PushID(plugin.file.c_str());
    ImGui::Separator();
    const auto color = !plugin.error.empty() ? kWarning
                       : plugin.active       ? kAccent
                                             : ImGui::GetStyleColorVec4(ImGuiCol_TextDisabled);
    ImGui::TextColored(color, "%s", state_label(plugin.state));
    ImGui::SameLine();
    ImGui::TextWrapped("%s  %s", plugin.name.c_str(), plugin.version.c_str());
    ImGui::TextDisabled("%s", plugin.file.c_str());
    ImGui::BeginDisabled(pending);
    if (plugin.active && plugin.unloadable) {
        if (ImGui::Button("重新加载")) {
            plugins_.request_ui_reload(plugin.file);
        }
        ImGui::SameLine();
        if (ImGui::Button("卸载")) {
            plugins_.request("unload", plugin.file);
        }
    } else if (plugin.active) {
        ImGui::TextDisabled("进程常驻插件：保留至进程退出");
    } else if (plugin.state == PluginState::Stopping) {
        // The worker clears the previous error when it starts an unload attempt.
        if (plugin.error.empty()) {
            ImGui::TextDisabled("正在等待插件释放资源…");
        } else if (ImGui::SmallButton("重试卸载")) {
            plugins_.request("unload", plugin.file);
        }
    } else if (plugin.state != PluginState::Loading && ImGui::SmallButton("加载")) {
        plugins_.request("load", plugin.file);
    }
    ImGui::EndDisabled();
    if (!plugin.error.empty()) {
        ImGui::PushStyleColor(ImGuiCol_Text, kWarning);
        ImGui::TextWrapped("%s", plugin.error.c_str());
        ImGui::PopStyleColor();
        if (ImGui::SmallButton("复制错误信息")) {
            ImGui::SetClipboardText((plugin.file + "\n" + plugin.error).c_str());
        }
    }
    ImGui::PopID();
}

} // namespace ark::core
