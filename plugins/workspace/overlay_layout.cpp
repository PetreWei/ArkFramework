#include "overlay_layout.h"
#include "../common/stage_selection.h"

#include <algorithm>
#include <imgui.h>
#include <imgui_internal.h>

namespace ark::workspace {
namespace {
constexpr int locked = ImGuiWindowFlags_NoMove | ImGuiWindowFlags_NoResize |
                       ImGuiWindowFlags_NoCollapse | ImGuiWindowFlags_NoSavedSettings;
constexpr auto navigation = ui::navigation;

// Apply only while the independent workspace owns the frame. Keep the game
// overlay's palette and each plugin's explicit style overrides intact.
struct Tint {
    ImGuiCol slot;
    ImVec4 value;
};
constexpr Tint palette[] = {
    {ImGuiCol_Text,           {.91f, .94f, .97f, 1.f}},
    {ImGuiCol_PopupBg,        {.075f, .11f, .15f, 1.f}},
    {ImGuiCol_TableRowBgAlt,  {.46f, .74f, .9f, .044f}},
    {ImGuiCol_Separator,      {.18f, .25f, .30f, 1.f}},
    {ImGuiCol_WindowBg,       {.065f, .085f, .11f, 1.f}},
    {ImGuiCol_ChildBg,        {.045f, .062f, .084f, 1.f}},
    {ImGuiCol_TitleBg,        {.09f, .135f, .17f, 1.f}},
    {ImGuiCol_TitleBgActive,  {.10f, .21f, .25f, 1.f}},
    {ImGuiCol_Border,         {.18f, .25f, .30f, 1.f}},
    {ImGuiCol_FrameBg,        {.11f, .16f, .21f, 1.f}},
    {ImGuiCol_FrameBgHovered, {.14f, .26f, .31f, 1.f}},
    {ImGuiCol_FrameBgActive,  {.13f, .32f, .34f, 1.f}},
    {ImGuiCol_Button,         {.12f, .23f, .29f, 1.f}},
    {ImGuiCol_ButtonHovered,  {.14f, .37f, .39f, 1.f}},
    {ImGuiCol_ButtonActive,   {.10f, .30f, .32f, 1.f}},
    {ImGuiCol_Header,         {.12f, .32f, .34f, 1.f}},
    {ImGuiCol_HeaderHovered,  {.16f, .38f, .40f, 1.f}},
    {ImGuiCol_HeaderActive,   {.13f, .43f, .44f, 1.f}},
    {ImGuiCol_CheckMark,      {.38f, .84f, .81f, 1.f}},
    {ImGuiCol_SliderGrab,     {.38f, .84f, .81f, 1.f}},
    {ImGuiCol_Tab,            {.10f, .17f, .22f, 1.f}},
    {ImGuiCol_TabHovered,     {.15f, .41f, .43f, 1.f}},
    {ImGuiCol_TabSelected,    {.12f, .35f, .37f, 1.f}},
    {ImGuiCol_TableHeaderBg,  {.10f, .17f, .22f, 1.f}},
    {ImGuiCol_TextDisabled,   {.61f, .69f, .74f, 1.f}},
};

void rectangle(Rect r) {
    const ImVec2 size{r.w, r.h};
    ImGui::SetNextWindowPos({r.x, r.y});
    ImGui::SetNextWindowSize(size);
    ImGui::SetNextWindowSizeConstraints(size, size);
    ImGui::SetNextWindowCollapsed(false);
}

float button_width(const char* label) {
    return ImGui::CalcTextSize(label, nullptr, true).x + 2 * ImGui::GetStyle().FramePadding.x;
}

bool toggle(const char* label, bool enabled, const char* hint) {
    ImGui::PushStyleColor(ImGuiCol_Button, enabled ? ImVec4{.10f, .24f, .27f, 1.f}
                                                   : ImVec4{.12f, .16f, .20f, 1.f});
    if (enabled) ImGui::PushStyleColor(ImGuiCol_Text, {.53f, .95f, .88f, 1.f});
    const bool clicked = ImGui::Button(label);
    ImGui::PopStyleColor(enabled ? 2 : 1);
    ImGui::SetItemTooltip("%s  ·  %s", hint, enabled ? "已开启" : "已关闭");
    return clicked;
}
} // namespace

bool WorkspaceLayout::tab(Kind kind) const {
    if (kind == Kind::Manager || kind == Kind::Launcher) return !grid_.sidebar;
    return kind != Kind::Meter || !grid_.split;
}

void WorkspaceLayout::draw_tabs(float width) {
    float total = 0;
    const char* preview = "选择面板";
    for (const auto& page : pages_) {
        if (!tab(page.kind)) continue;
        if (page.id == pending_) selected_ = page.id;
        if (page.id == selected_) preview = page.label.c_str();
        total += button_width(page.label.c_str()) + ImGui::GetStyle().ItemSpacing.x;
    }
    pending_ = 0;
    if (!total) {
        ImGui::Dummy({1, ImGui::GetFrameHeight()});
        return;
    }
    if (total > width) {
        const std::string title(preview, ImGui::FindRenderedTextEnd(preview));
        ImGui::SetNextItemWidth((std::max)(width, ImGui::GetFrameHeight()));
        if (ImGui::BeginCombo("##pages", title.c_str())) {
            for (const auto& page : pages_) {
                if (!tab(page.kind)) continue;
                if (ImGui::Selectable(page.label.c_str(), selected_ == page.id)) selected_ = page.id;
                if (page.id == selected_) ImGui::SetItemDefaultFocus();
            }
            ImGui::EndCombo();
        }
        return;
    }
    bool first = true;
    for (const auto& page : pages_) {
        if (!tab(page.kind)) continue;
        if (!first) ImGui::SameLine();
        first = false;
        const bool active = selected_ == page.id;
        ImGui::PushStyleColor(ImGuiCol_Button, active ? ImVec4{.10f, .27f, .30f, 1.f}
                                                     : ImVec4{0.f, 0.f, 0.f, 0.f});
        if (ImGui::Button(page.label.c_str())) selected_ = page.id;
        ImGui::PopStyleColor();
        if (active) {
            const ImVec2 lo = ImGui::GetItemRectMin(), hi = ImGui::GetItemRectMax();
            ImGui::GetWindowDrawList()->AddRectFilled({lo.x + 6, hi.y - 2}, {hi.x - 6, hi.y},
                                                       IM_COL32(91, 224, 204, 255), 1);
        }
    }
}

void WorkspaceLayout::draw_navigation(bool can_pin) {
    const auto size = ImGui::GetIO().DisplaySize;
    const bool can_sidebar = can_show_sidebar(size.x, size.y);
    const bool waves = !waves_.stages.empty();
    const float space = ImGui::GetStyle().ItemSpacing.x;
    const float available = ImGui::GetContentRegionAvail().x;
    const float layout_width = button_width("布局") + space;
    const float controls = (can_sidebar ? button_width("侧栏") + space : 0) +
                           (can_pin ? button_width("固定统计") + space : 0) +
                           button_width("光标") + space;
    const float extras = (waves ? button_width("出兵表") + space : 0) +
                         (tools_ ? button_width("资源库") + space : 0);
    const bool compact = available - controls - extras < ImGui::GetFontSize() * 21;
    const float tools = (compact ? layout_width : controls) + extras;
    const float left = ImGui::GetCursorPosX();
    const float tabs = available - tools;
    const bool show_status = !status_.empty() &&
                             tabs > ImGui::GetFontSize() * 26 + ImGui::CalcTextSize(status_.c_str()).x;
    const float reserved = show_status ? ImGui::CalcTextSize(status_.c_str()).x + 24 : 0;
    if (tabs >= ImGui::GetFrameHeight()) {
        draw_tabs(tabs - reserved);
        if (show_status) {
            ImGui::SameLine(left + tabs - reserved + 8);
            ImGui::TextDisabled("%s", status_.c_str());
        }
        ImGui::SameLine(left + tabs + space);
    } else {
        // Very small windows get two rows instead of clipping the active selector.
        draw_tabs(available);
    }
    if (compact) {
        if (ImGui::Button("布局")) ImGui::OpenPopup("##layout");
        if (ImGui::BeginPopup("##layout")) {
            ImGui::MenuItem("侧栏", nullptr, &sidebar_, can_sidebar);
            ImGui::MenuItem("固定统计", nullptr, &pin_, can_pin);
            ImGui::MenuItem("光标", nullptr, &pointer_);
            ImGui::EndPopup();
        }
    } else {
        if (can_sidebar) {
            if (toggle("侧栏", sidebar_, "固定插件管理器")) sidebar_ = !sidebar_;
            ImGui::SameLine();
        }
        if (can_pin) {
            if (toggle("固定统计", pin_, "在面板下方显示伤害统计")) pin_ = !pin_;
            ImGui::SameLine();
        }
        if (toggle("光标", pointer_, "工作台绘制额外光标")) pointer_ = !pointer_;
    }
    if (waves) {
        ImGui::SameLine();
        draw_waves();
    }
    if (tools_) {
        ImGui::SameLine();
        tools_();
    }
}

void WorkspaceLayout::draw_divider() {
    ImGui::PushStyleVar(ImGuiStyleVar_WindowMinSize, {1, 1});
    ImGui::PushStyleVar(ImGuiStyleVar_WindowPadding, {0, 0});
    const Rect r = grid_.divider;
    rectangle(r);
    if (ImGui::Begin("##WorkspaceDivider", nullptr, locked | ImGuiWindowFlags_NoDecoration |
                     ImGuiWindowFlags_NoBackground | ImGuiWindowFlags_NoNav)) {
        ImGui::InvisibleButton("##drag", {r.w, r.h});
        const bool hover = ImGui::IsItemHovered();
        const bool active = ImGui::IsItemActive();
        if (active || hover) {
            ImGui::SetMouseCursor(ImGuiMouseCursor_ResizeNS);
            if (ImGui::IsMouseDoubleClicked(0)) {
                fraction_ = .34f;
            } else if (active && ImGui::IsMouseDragging(0)) {
                const float total = grid_.page.h + grid_.meter.h;
                const float h = grid_.meter.y + grid_.meter.h - ImGui::GetIO().MousePos.y - gap / 2;
                fraction_ = std::clamp(h, min_meter, total - min_page) / total;
            }
            if (hover && !active) ImGui::SetTooltip("拖动调整统计区域高度，双击恢复默认");
        }
        const float mid = r.x + r.w / 2;
        ImGui::GetWindowDrawList()->AddRectFilled({mid - 42, r.y + 3}, {mid + 42, r.y + 7},
            active || hover ? IM_COL32(96, 218, 206, 255) : IM_COL32(86, 108, 124, 255), 2);
    }
    ImGui::End();
    ImGui::PopStyleVar(2);
}

void WorkspaceLayout::draw_waves() {
    constexpr auto title = "出兵表###WaveIndex";
    if (ImGui::Button("出兵表")) {
        ImGui::OpenPopup(title);
    }
    const auto size = ImGui::GetIO().DisplaySize;
    ImGui::SetNextWindowPos({size.x * .5f, size.y * .5f}, ImGuiCond_Always, {.5f, .5f});
    ImGui::SetNextWindowSize({(std::min)(1020.f, size.x - 28), (std::min)(710.f, size.y - 28)});
    bool open = true;
    if (ImGui::BeginPopupModal(title, &open, locked)) {
        if (locating_) {
            locating_ = false;
            bool ended = false;
            const auto id = ui::read_stage(ended);
            candidates_ = waves_.find_stage(id);
            search_[0] = 0;
            stage_ = candidates_.size() == 1 ? candidates_.front() : -1;
            location_ = ended ? "最近结束的战斗   " : "当前战斗   ";
            location_ += id;
            if (id.empty()) {
                location_ = "未收到关卡 ID，请确认伤害统计已加载并记录过战斗。";
            } else if (candidates_.empty()) {
                location_ += "   /   未收录，请尝试手动查找。";
            } else if (candidates_.size() > 1) {
                location_ += "   /   多个关卡共用此文件，请选择难度。";
            }
        }
        ImGui::SetNextItemWidth(-170);
        const bool changed =
            ImGui::InputTextWithHint("##query", "关卡编号、名称或 ID", search_, sizeof(search_));
        ImGui::SameLine();
        const bool clear = ImGui::Button("清空");
        ImGui::SameLine();
        if (ImGui::Button("定位战斗")) {
            ui::request_stage();
            locating_ = true;
        }
        if (clear) {
            search_[0] = 0;
        }
        auto matches = [&](const WaveIndex::Stage& s) {
            return !*search_ || ImStristr(s.label.c_str(), nullptr, search_, nullptr) ||
                   ImStristr(s.id.c_str(), nullptr, search_, nullptr);
        };
        if (changed || clear) {
            candidates_.clear();
            location_.clear();
            stage_ = -1;
            for (int i = 0; i < (int)waves_.stages.size(); ++i) {
                const auto& s = waves_.stages[i];
                if (!matches(s)) {
                    continue;
                }
                if (stage_ < 0) {
                    stage_ = i;
                }
                if (!ImStricmp(s.id.c_str(), search_) || !ImStricmp(s.code.c_str(), search_)) {
                    stage_ = i;
                    break;
                }
            }
        }
        if (!location_.empty()) ImGui::TextWrapped("%s", location_.c_str());
        if (stage_ >= 0 || !candidates_.empty()) {
            ImGui::SetNextItemWidth(-1);
            const char* preview = stage_ < 0 ? "请选择关卡与难度" : waves_.stages[stage_].label.c_str();
            if (ImGui::BeginCombo("##stage", preview,
                                  ImGuiComboFlags_HeightLarge)) {
                const auto count = candidates_.empty() ? waves_.stages.size() : candidates_.size();
                for (int n = 0; n < static_cast<int>(count); ++n) {
                    int i = candidates_.empty() ? n : candidates_[n];
                    auto& s = waves_.stages[i];
                    if (!matches(s)) {
                        continue;
                    }
                    ImGui::PushID(i);
                    if (ImGui::Selectable(s.label.c_str(), i == stage_)) {
                        stage_ = i;
                    }
                    if (i == stage_) {
                        ImGui::SetItemDefaultFocus();
                    }
                    if (ImGui::IsItemHovered()) {
                        ImGui::SetTooltip("%s", s.id.c_str());
                    }
                    ImGui::PopID();
                }
                ImGui::EndCombo();
            }
        } else if (location_.empty()) {
            ImGui::TextDisabled("本地索引中没有匹配项。可尝试关卡编号或完整 ID。");
        }
        if (stage_ >= 0) {
            const auto& s = waves_.stages[stage_];
            if (ImGui::Button("复制关卡 ID")) {
                ImGui::SetClipboardText(s.id.c_str());
            }
            ImGui::SameLine();
            ImGui::TextColored({.38f, .84f, .81f, 1.f}, "%s   /   %d 条出兵指令   /   数量合计 %d",
                               s.id.c_str(), s.rows, s.total);
            ImGui::TextWrapped(
                "本地关卡文件 · 仅主波次。延迟从所属片段起算，单位秒。查阅不会更改游戏内选择。");
            if (s.branches || s.conditional) {
                ImGui::TextColored({1.f, .75f, .38f, 1.f},
                                   "存在分支或条件，指令合计不代表实际出场数。");
            }
            constexpr int flags = ImGuiTableFlags_RowBg | ImGuiTableFlags_ScrollY |
                                  ImGuiTableFlags_ScrollX | ImGuiTableFlags_BordersInnerV |
                                  ImGuiTableFlags_Resizable;
            if (ImGui::BeginTable("##spawns", 7, flags,
                                  {0, (std::max)(96.f, ImGui::GetContentRegionAvail().y)},
                                  (std::max)(720.f, ImGui::GetContentRegionAvail().x))) {
                ImGui::TableSetupColumn("波次", ImGuiTableColumnFlags_WidthFixed, 56);
                ImGui::TableSetupColumn("片段", ImGuiTableColumnFlags_WidthFixed, 56);
                ImGui::TableSetupColumn("敌人", ImGuiTableColumnFlags_WidthStretch);
                for (auto name : {"数量", "延迟", "间隔", "路线 ID"}) {
                    ImGui::TableSetupColumn(name, ImGuiTableColumnFlags_WidthFixed, 76);
                }
                ImGui::TableSetupScrollFreeze(0, 1);
                ImGui::TableHeadersRow();
                if (changed || clear ||
                    ImGui::GetStateStorage()->GetInt(ImGui::GetID("##last"), -1) != stage_) {
                    ImGui::SetScrollY(0);
                    ImGui::GetStateStorage()->SetInt(ImGui::GetID("##last"), stage_);
                }
                ImGuiListClipper clip;
                clip.Begin(s.rows);
                while (clip.Step()) {
                    for (int i = clip.DisplayStart; i < clip.DisplayEnd; ++i) {
                        const auto& row = waves_.rows[s.first + i];
                        ImGui::TableNextRow();
                        for (int field : {0, 1, 7, 3, 2, 4, 5}) {
                            if (!ImGui::TableNextColumn()) {
                                continue;
                            }
                            if (field == 7) {
                                const bool conditional = waves_.cell(row, 8)[0] == '1';
                                ImGui::Text("%s%s", waves_.cell(row, 7), conditional ? "  *" : "");
                                if (ImGui::IsItemHovered()) {
                                    ImGui::SetTooltip("%s%s", waves_.cell(row, 6),
                                                      conditional ? "   /   条件出兵" : "");
                                }
                            } else {
                                ImGui::TextUnformatted(waves_.cell(row, field));
                            }
                        }
                    }
                }
                ImGui::EndTable();
            }
        }
        ImGui::EndPopup();
    }
}

void WorkspaceLayout::begin() {
    const auto size = ImGui::GetIO().DisplaySize;
    // Store only scalars in the host context. No plugin-owned pointers survive a reload.
    if (auto* window = ImGui::FindWindowByName(navigation)) {
        auto& state = window->StateStorage;
        sidebar_ = state.GetBool(6, false);
        pointer_ = state.GetBool(4, true);
        pin_ = state.GetBool(2, true);
        fraction_ = state.GetFloat(3, .34f);
        if (pages_.empty()) selected_ = static_cast<unsigned>(state.GetInt(5, 0));
    }
    bool launcher = false, meter = false, content = false;
    for (const auto& page : pages_) {
        launcher |= page.kind == Kind::Launcher;
        meter |= page.kind == Kind::Meter;
        content |= page.kind == Kind::Content;
    }
    const float row_height = ImGui::GetFontSize() + 12;
    const float minimum_width = 2 * gap + 16 + row_height + ImGui::CalcTextSize("布局").x + 28 +
                                (tools_ ? ImGui::CalcTextSize("资源库").x + 28 : 0) +
                                (!waves_.stages.empty() ? ImGui::CalcTextSize("出兵表").x + 28 : 0);
    const float header = (std::max)(nav_height, 16 + row_height) +
                         (size.x < minimum_width ? row_height + 4 : 0);
    grid_ = arrange(size.x, size.y, sidebar_, launcher, meter && content, fraction_, header);
    const bool can_pin = grid_.split;
    if (!pin_ && can_pin) grid_ = arrange(size.x, size.y, sidebar_, launcher, false, fraction_, header);
    seen_.clear();
    for (const auto& tint : palette) ImGui::PushStyleColor(tint.slot, tint.value);
    ImGui::PushStyleVar(ImGuiStyleVar_FrameRounding, 4.f);
    ImGui::PushStyleVar(ImGuiStyleVar_WindowRounding, 6.f);
    ImGui::PushStyleVar(ImGuiStyleVar_GrabRounding, 3.f);
    if (grid_.split) draw_divider();

    rectangle(grid_.navigation);
    ImGui::PushStyleVar(ImGuiStyleVar_FramePadding, {10, 6});
    ImGui::PushStyleVar(ImGuiStyleVar_WindowPadding, {8, 8});
    ImGui::PushStyleVar(ImGuiStyleVar_ItemSpacing, {8, 4});
    if (ImGui::Begin(navigation, nullptr, locked | ImGuiWindowFlags_NoDecoration)) {
        draw_navigation(can_pin);
        auto* state = ImGui::GetStateStorage();
        state->SetBool(4, pointer_);
        state->SetBool(6, sidebar_);
        state->SetBool(2, pin_);
        state->SetFloat(3, fraction_);
    }
    ImGui::End();
    ImGui::PopStyleVar(3);
    ArkSetWindowPlacement(place, this);
}

void WorkspaceLayout::place(void* state, const char* name, bool*& open, int& flags) {
    auto& layout = *static_cast<WorkspaceLayout*>(state);
    const std::string title(name, ImGui::FindRenderedTextEnd(name));
    if (title.empty() || (flags & ImGuiWindowFlags_NoInputs) == ImGuiWindowFlags_NoInputs) return;
    const Kind kind = title == "ArkFramework 插件管理器" ? Kind::Manager :
                      title == "本地战斗" ? Kind::Launcher :
                      title == "干员伤害统计" ? Kind::Meter : Kind::Content;
    flags = (flags & ~ImGuiWindowFlags_AlwaysAutoResize) | locked;
    if (kind != Kind::Content) open = nullptr;
    auto* window = ImGui::FindWindowByName(name);
    const unsigned id = window->ID;
    layout.seen_.push_back({id, kind, (kind == Kind::Manager ? "设置" : title) +
                                      "###page" + std::to_string(id)});
    const auto& g = layout.grid_;
    if (!layout.tab(kind)) {
        if (kind == Kind::Manager) rectangle(g.manager);
        if (kind == Kind::Launcher && g.launcher.h) rectangle(g.launcher);
        if (kind == Kind::Meter) rectangle(g.meter);
        if (kind != Kind::Launcher || g.launcher.h) return;
        // Reserve space on the next frame before showing a new launcher.
    } else {
        if (!layout.selected_ && kind == Kind::Content) layout.selected_ = id;
        rectangle(g.page);
        if (layout.selected_ == id) return;
    }
    window->HiddenFramesCanSkipItems = 2;
    flags |= ImGuiWindowFlags_NoInputs | ImGuiWindowFlags_NoFocusOnAppearing;
}

void WorkspaceLayout::end() {
    ArkSetWindowPlacement(nullptr, nullptr);
    ImGui::PopStyleVar(3);
    ImGui::PopStyleColor(IM_ARRAYSIZE(palette));
    // Unity can hide the OS pointer even over a separate desktop window.
    // Use the same logical coordinates as hit testing. The core resets
    // MouseDrawCursor before Render(), so submit directly to the foreground.
    const auto& io = ImGui::GetIO();
    const auto p = io.MousePos;
    if (pointer_ && p.x >= 0 && p.y >= 0 && p.x < io.DisplaySize.x && p.y < io.DisplaySize.y) {
        auto cursor = ImGui::GetMouseCursor();
        if (cursor == ImGuiMouseCursor_None) cursor = ImGuiMouseCursor_Arrow;
        ImGui::RenderMouseCursor(p, 1.35f, cursor, IM_COL32(126, 255, 232, 255),
                                 IM_COL32(3, 14, 22, 255), IM_COL32(0, 0, 0, 130));
    }
    unsigned first = 0;
    bool found = false;
    const bool restoring = pages_.empty() && selected_ != 0;
    for (const auto& page : seen_) {
        if (!tab(page.kind)) continue;
        if (!first) first = page.id;
        found |= selected_ == page.id;
        if (page.kind == Kind::Content &&
            std::none_of(pages_.begin(), pages_.end(), [&](const Page& old) {
                return old.id == page.id;
            })) pending_ = page.id;
    }
    if (restoring && found) pending_ = 0;
    if (!found) {
        selected_ = first;
        for (const auto& page : seen_) {
            if (page.kind == Kind::Content) {
                selected_ = page.id;
                break;
            }
        }
    }
    auto manager = std::find_if(seen_.begin(), seen_.end(), [](const Page& page) {
        return page.kind == Kind::Manager;
    });
    if (manager != seen_.end()) std::rotate(manager, manager + 1, seen_.end());
    if (auto* nav = ImGui::FindWindowByName(navigation)) {
        nav->StateStorage.SetInt(5, static_cast<int>(selected_));
    }
    pages_.swap(seen_);
}
} // namespace ark::workspace
