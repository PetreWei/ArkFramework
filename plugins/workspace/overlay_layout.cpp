#include "overlay_layout.h"

#include <algorithm>
#include <imgui.h>
#include <imgui_internal.h>

namespace ark::workspace {
namespace {
constexpr float gap = 10.f;
constexpr float nav_height = 48.f;
constexpr float launcher_height = 158.f;
constexpr int locked = ImGuiWindowFlags_NoMove | ImGuiWindowFlags_NoResize |
                       ImGuiWindowFlags_NoCollapse | ImGuiWindowFlags_NoSavedSettings;

void rectangle(float x, float y, float width, float height) {
    const ImVec2 size{(std::max)(32.f, width), (std::max)(32.f, height)};
    ImGui::SetNextWindowPos({x, y});
    ImGui::SetNextWindowSize(size);
    ImGui::SetNextWindowSizeConstraints(size, size);
    ImGui::SetNextWindowCollapsed(false);
}
} // namespace

void WorkspaceLayout::begin() {
    const auto size = ImGui::GetIO().DisplaySize;
    wide_ = size.x >= 1100 && size.y >= 570;
    left_ = wide_ ? std::clamp(size.x * .24f, 340.f, 420.f) + 2 * gap : gap;
    top_ = gap + nav_height + gap;
    seen_.clear();
    saw_launcher_ = false;

    // Discover pages during plugin callbacks, then use the last complete list for
    // navigation. ImGui IDs stay stable even when a plugin changes its title.
    rectangle(left_, gap, size.x - left_ - gap, nav_height);
    ImGui::PushStyleColor(ImGuiCol_WindowBg, {.065f, .085f, .11f, 1.f});
    ImGui::PushStyleColor(ImGuiCol_TabSelected, {.12f, .35f, .37f, 1.f});
    ImGui::PushStyleVar(ImGuiStyleVar_FramePadding, {12, 6});
    if (ImGui::Begin("##WorkspacePages", nullptr, locked | ImGuiWindowFlags_NoDecoration)) {
        if (pages_.empty()) {
            ImGui::TextDisabled("插件工作台");
        } else if (ImGui::BeginTabBar("##pages", ImGuiTabBarFlags_FittingPolicyScroll |
                                      ImGuiTabBarFlags_TabListPopupButton |
                                      ImGuiTabBarFlags_AutoSelectNewTabs)) {
            for (const auto& page : pages_) {
                if (ImGui::BeginTabItem(page.label.c_str())) {
                    selected_ = page.id;
                    ImGui::EndTabItem();
                }
            }
            ImGui::EndTabBar();
        }
    }
    ImGui::End();
    ImGui::PopStyleVar();
    ImGui::PopStyleColor(2);
    ArkSetWindowPlacement(place, this);
}

void WorkspaceLayout::place(void* state, const char* name, bool*& open, int& flags) {
    auto& layout = *static_cast<WorkspaceLayout*>(state);
    const auto size = ImGui::GetIO().DisplaySize;
    const std::string title(name, ImGui::FindRenderedTextEnd(name));
    const bool manager = title == "ArkFramework 插件管理器";
    const bool launcher = title == "本地战斗";
    const bool meter = title == "干员伤害统计";
    if (title.empty() || (flags & ImGuiWindowFlags_NoInputs) == ImGuiWindowFlags_NoInputs) {
        return;
    }
    flags = (flags & ~ImGuiWindowFlags_AlwaysAutoResize) | locked;
    if (manager || launcher || meter) {
        open = nullptr;
    }
    if (layout.wide_ && (manager || launcher)) {
        const float width = layout.left_ - 2 * gap;
        if (manager) {
            const float reserved = layout.launcher_ ? launcher_height + gap : 0;
            rectangle(gap, gap, width, size.y - 2 * gap - reserved);
        } else {
            layout.saw_launcher_ = true;
            rectangle(gap, size.y - gap - launcher_height, width, launcher_height);
        }
        return;
    }
    auto* window = ImGui::FindWindowByName(name);
    const unsigned id = window->ID;
    layout.seen_.push_back({id, (manager ? "插件管理器" : title) + "###page" + std::to_string(id)});
    if (!layout.selected_) {
        layout.selected_ = id;
    }
    rectangle(layout.left_, layout.top_, size.x - layout.left_ - gap, size.y - layout.top_ - gap);
    if (layout.selected_ != id) {
        // Begin decrements this counter once before computing visibility.
        window->HiddenFramesCanSkipItems = 2;
        flags |= ImGuiWindowFlags_NoInputs | ImGuiWindowFlags_NoFocusOnAppearing;
    }
}

void WorkspaceLayout::end() {
    ArkSetWindowPlacement(nullptr, nullptr);
    launcher_ = saw_launcher_;
    pages_.swap(seen_);
    if (std::none_of(pages_.begin(), pages_.end(), [this](const Page& page) {
            return page.id == selected_;
        })) {
        selected_ = pages_.empty() ? 0 : pages_.front().id;
    }
}
} // namespace ark::workspace
