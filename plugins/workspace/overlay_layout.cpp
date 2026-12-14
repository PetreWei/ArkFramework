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

bool toggle(const char* label, bool enabled) {
    if (enabled) ImGui::PushStyleColor(ImGuiCol_Button, {.10f, .34f, .35f, 1.f});
    const bool clicked = ImGui::Button(label);
    if (enabled) ImGui::PopStyleColor();
    ImGui::SameLine();
    return clicked;
}
} // namespace

bool WorkspaceLayout::tab(Kind kind) const {
    if (kind == Kind::Manager || kind == Kind::Launcher) return !grid_.sidebar;
    return kind != Kind::Meter || !grid_.split;
}

void WorkspaceLayout::draw_tabs() {
    if (!ImGui::BeginTabBar("##pages", ImGuiTabBarFlags_FittingPolicyScroll |
                                       ImGuiTabBarFlags_TabListPopupButton)) return;
    for (const auto& page : pages_) {
        if (!tab(page.kind)) continue;
        const auto flags = page.id == pending_ ? ImGuiTabItemFlags_SetSelected : 0;
        if (ImGui::BeginTabItem(page.label.c_str(), nullptr, flags)) {
            selected_ = page.id;
            ImGui::EndTabItem();
        }
    }
    ImGui::EndTabBar();
    pending_ = 0;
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
    ImGui::SameLine();
}

void WorkspaceLayout::begin() {
    const auto size = ImGui::GetIO().DisplaySize;
    // Store only scalars in the host context. No plugin-owned pointers survive a reload.
    if (auto* window = ImGui::FindWindowByName(navigation)) {
        auto& state = window->StateStorage;
        sidebar_ = state.GetBool(1, true);
        pointer_ = state.GetBool(4, true);
        pin_ = state.GetBool(2, true);
        fraction_ = state.GetFloat(3, .34f);
    }
    bool launcher = false, meter = false, content = false;
    for (const auto& page : pages_) {
        launcher |= page.kind == Kind::Launcher;
        meter |= page.kind == Kind::Meter;
        content |= page.kind == Kind::Content;
    }
    grid_ = arrange(size.x, size.y, sidebar_, launcher, meter && content, fraction_);
    const bool can_pin = grid_.split;
    if (!pin_ && can_pin) grid_ = arrange(size.x, size.y, sidebar_, launcher, false, fraction_);
    seen_.clear();
    for (const auto& tint : palette) ImGui::PushStyleColor(tint.slot, tint.value);
    if (grid_.split) draw_divider();

    rectangle(grid_.navigation);
    ImGui::PushStyleVar(ImGuiStyleVar_FramePadding, {10, 6});
    if (ImGui::Begin(navigation, nullptr, locked | ImGuiWindowFlags_NoDecoration)) {
        if (can_show_sidebar(size.x, size.y) && toggle("侧栏", sidebar_)) sidebar_ = !sidebar_;
        if (can_pin && toggle("固定统计", pin_)) pin_ = !pin_;
        if (!waves_.stages.empty() && size.x >= 320) draw_waves();
        if (grid_.navigation.w >= 540 && toggle("光标", pointer_)) pointer_ = !pointer_;
        auto* state = ImGui::GetStateStorage();
        state->SetBool(4, pointer_);
        state->SetBool(1, sidebar_);
        state->SetBool(2, pin_);
        state->SetFloat(3, fraction_);
        draw_tabs();
    }
    ImGui::End();
    ImGui::PopStyleVar();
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
    layout.seen_.push_back({id, kind, (kind == Kind::Manager ? "插件管理器" : title) +
                                      "###page" + std::to_string(id)});
    const auto& g = layout.grid_;
    if (!layout.tab(kind)) {
        if (kind == Kind::Manager) rectangle(g.manager);
        if (kind == Kind::Launcher && g.launcher.h) rectangle(g.launcher);
        if (kind == Kind::Meter) rectangle(g.meter);
        if (kind != Kind::Launcher || g.launcher.h) return;
        // Reserve space on the next frame before showing a new launcher.
    } else {
        if (!layout.selected_) layout.selected_ = id;
        rectangle(g.page);
        if (layout.selected_ == id) return;
    }
    window->HiddenFramesCanSkipItems = 2;
    flags |= ImGuiWindowFlags_NoInputs | ImGuiWindowFlags_NoFocusOnAppearing;
}

void WorkspaceLayout::end() {
    ArkSetWindowPlacement(nullptr, nullptr);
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
    for (const auto& page : seen_) {
        if (!tab(page.kind)) continue;
        if (!first) first = page.id;
        found |= selected_ == page.id;
        if (page.kind == Kind::Content &&
            std::none_of(pages_.begin(), pages_.end(), [&](const Page& old) {
                return old.id == page.id;
            })) pending_ = page.id;
    }
    if (!found) selected_ = first;
    pages_.swap(seen_);
}
} // namespace ark::workspace
