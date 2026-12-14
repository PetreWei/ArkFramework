#include "resource_browser.h"
#include <ark/portrait_gpu.h>
#include <imgui.h>
#include <algorithm>
#include <cmath>
#include <string_view>

namespace ark::workspace {
namespace {
std::string fold(std::string s) {
    for (auto& c : s) if ('A' <= c && c <= 'Z') c += 'a' - 'A';
    return s;
}
const char* category(const ArkResourceEntryV1& entry) {
    static constexpr struct { std::string_view id; const char* label; } names[] = {
        {"MAIN","主线"}, {"ACTIVITY","活动"}, {"CAMPAIGN","剿灭"}, {"DAILY","资源收集"},
        {"GUIDE","教学"}, {"SUB","支线"}, {"WARRIOR","近卫"}, {"CASTER","术师"},
        {"SNIPER","狙击"}, {"SPECIAL","特种"}, {"SUPPORT","辅助"}, {"TANK","重装"},
        {"PIONEER","先锋"}, {"MEDIC","医疗"}
    };
    for (const auto& item : names) if (item.id == entry.category) return item.label;
    return entry.category;
}

const char* variant(const ArkResourceEntryV1& entry) {
    // Presentation only. Always use the full stage ID for lookups.
    const std::string_view id = entry.id;
    if (id.ends_with("#f#")) return "突袭";
    if (id.starts_with("tough_")) return "磨难";
    if (id.ends_with("#s")) return "六星";
    return "";
}
void portrait(const Portrait& image, ark::ui::PortraitTexture& texture) {
    const auto p = ImGui::GetCursorScreenPos();
    auto* draw = ImGui::GetWindowDrawList();
    const float unit = ImGui::GetFontSize() > 20 ? 2.f : 1.f;
    const float x = std::floor(p.x), y = std::floor(p.y);
    constexpr int n = Portrait::side;
    ImGui::Dummy({unit * n, unit * n});
    if (!ImGui::IsItemVisible()) return;
    if (texture.draw(draw,{x,y},{x+unit*n,y+unit*n},image.rgba.data(),n,128)) return;
    for (int j = 0; j < n; ++j) {
        const auto* row = image.rgba.data() + j * n;
        for (int i = 0; i < n;) {
            const int start = i++;
            while (i < n && row[i] == row[start]) ++i;
            if (row[start] >> 24)
                draw->AddRectFilled({x + start * unit, y + j * unit},
                                    {x + i * unit, y + (j + 1) * unit}, row[start]);
        }
    }
}
} // namespace

void ResourceBrowser::filter(const ArkResourcesV1& s) {
    const auto count = characters_ ? s.character_count : s.stage_count;
    auto at = characters_ ? s.character_at : s.stage_at;
    const auto key = fold(query_);
    matches_.clear();
    std::vector<unsigned> partial;
    for (unsigned i = 0; i < count; ++i) {
        ArkResourceEntryV1 e{};
        if (!at(s.context, i, &e)) continue;
        if (key.empty() || key == fold(e.id) || key == fold(e.name) || key == fold(e.code))
            matches_.push_back(i);
        else if (fold(std::string(e.code) + " " + e.name + " " + e.id + " " + e.category +
                      " " + category(e) + " " + variant(e)).find(key)
                 != std::string::npos)
            partial.push_back(i);
    }
    matches_.insert(matches_.end(), partial.begin(), partial.end());
    selected_ = matches_.empty() ? -1 : static_cast<int>(matches_.front());
}

void ResourceBrowser::preview(const ArkResourcesV1& s, const ArkResourceEntryV1& e) {
    static ark::ui::PortraitTexture texture;
    if (characters_) {
        if (portrait_id_ != e.id) {
            texture = {};
            portrait_id_ = e.id;
            available_ = false;
            const auto size = s.avatar(s.context, e.id, nullptr, 0);
            if (size && size <= 4 * 1024 * 1024) {
                std::vector<unsigned char> bytes(size);
                available_ = s.avatar(s.context, e.id, bytes.data(), size) == size && portrait_.decode(bytes);
            }
        }
        if (available_) portrait(portrait_,texture);
        else ImGui::TextDisabled("暂无本地头像");
    }
    ImGui::Spacing();
    ImGui::TextColored({.38f,.87f,.8f,1}, "%s", e.code);
    ImGui::TextWrapped("%s", e.name);
    ImGui::Separator();
    if (characters_) ImGui::Text("稀有度  %u 星", e.rarity);
    ImGui::TextWrapped("%s   %s", category(e), variant(e));
    ImGui::TextWrapped("%s", e.id);
    if (ImGui::Button("复制 ID")) ImGui::SetClipboardText(e.id);
}

void ResourceBrowser::draw(const ArkResourcesV1& s) {
    constexpr auto title = "本地资源库###ResourceBrowser";
    if (ImGui::Button("资源库")) ImGui::OpenPopup(title);
    const auto size = ImGui::GetIO().DisplaySize;
    ImGui::SetNextWindowPos({size.x * .5f, size.y * .5f}, ImGuiCond_Always, {.5f, .5f});
    ImGui::SetNextWindowSize({std::clamp(size.x - 24, 160.f, 820.f),
                              std::clamp(size.y - 24, 160.f, 570.f)});
    bool open = true;
    if (!ImGui::BeginPopupModal(title, &open, ImGuiWindowFlags_NoResize | ImGuiWindowFlags_NoSavedSettings))
        return;
    if (!s.character_count && !s.stage_count) {
        ImGui::TextWrapped("缺少本地资源索引。生成 resource-index.tsv 后重新加载工作台。");
    } else {
        bool changed = ImGui::IsWindowAppearing();
        for (int i = 0; i < 2; ++i) {
            if (i) ImGui::SameLine();
            const bool active = characters_ == (i == 0);
            if (active) ImGui::PushStyleColor(ImGuiCol_Button, {.04f,.37f,.36f,1});
            if (ImGui::Button(i ? "关卡" : "干员") && !active) {
                characters_ = !characters_;
                query_[0] = 0;
                changed = true;
            }
            if (active) ImGui::PopStyleColor();
        }
        ImGui::SameLine();
        ImGui::SetNextItemWidth(-1);
        changed |= ImGui::InputTextWithHint("##lookup", "名称、编号、职业或 ID", query_, sizeof(query_));
        if (changed) filter(s);
        ImGui::TextDisabled("%zu / %u", matches_.size(), characters_ ? s.character_count : s.stage_count);
        auto at = characters_ ? s.character_at : s.stage_at;
        const bool narrow = ImGui::GetContentRegionAvail().x < ImGui::GetFontSize() * 25;
        const auto area = ImGui::GetContentRegionAvail();
        if (ImGui::BeginChild("##results", narrow ? ImVec2(0, area.y * .42f) : ImVec2(area.x*.55f,0),
                              ImGuiChildFlags_Borders)) {
            if (changed) ImGui::SetScrollY(0);
            if (matches_.empty()) ImGui::TextDisabled("没有匹配的条目");
            ImGuiListClipper clip;
            clip.Begin(static_cast<int>(matches_.size()));
            while (clip.Step()) for (int i = clip.DisplayStart; i < clip.DisplayEnd; ++i) {
                ArkResourceEntryV1 e{};
                if (!at(s.context, matches_[i], &e)) continue;
                ImGui::PushID(i);
                std::string label = std::string(e.code) + "   " + e.name;
                if (*variant(e)) label += std::string("   · ") + variant(e);
                if (ImGui::Selectable(label.c_str(), selected_ == static_cast<int>(matches_[i]),
                                      ImGuiSelectableFlags_NoAutoClosePopups)) selected_ = matches_[i];
                if (ImGui::IsItemHovered()) ImGui::SetTooltip("%s", e.id);
                ImGui::PopID();
            }
        }
        ImGui::EndChild();
        if (!narrow) ImGui::SameLine();
        if (ImGui::BeginChild("##preview", {0,0}, ImGuiChildFlags_Borders)) {
            ArkResourceEntryV1 e{};
            if (selected_ >= 0 && at(s.context, selected_, &e)) preview(s,e);
        }
        ImGui::EndChild();
    }
    ImGui::EndPopup();
}
} // namespace ark::workspace
