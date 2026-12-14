#include "overlay_layout.h"

#include <algorithm>
#include <imgui.h>
#include <imgui_internal.h>

namespace ark::workspace {
namespace {
constexpr int locked = ImGuiWindowFlags_NoMove | ImGuiWindowFlags_NoResize |
                       ImGuiWindowFlags_NoCollapse | ImGuiWindowFlags_NoSavedSettings;
constexpr auto navigation = "##WorkspacePages";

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

void WorkspaceLayout::begin() {
    const auto size = ImGui::GetIO().DisplaySize;
    // Store only scalars in the host context. No plugin-owned pointers survive a reload.
    if (auto* window = ImGui::FindWindowByName(navigation)) {
        auto& state = window->StateStorage;
        sidebar_ = state.GetBool(1, true);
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
        auto* state = ImGui::GetStateStorage();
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
