#include <algorithm>
#include <cstdio>
#include <string_view>

#include <imgui.h>

#include "../common/window_layout.h"
#include "meter.h"

namespace ark::damage_meter {
namespace {

constexpr ImVec2 kWindowSize{790, 430};
// Leave room for the manager at the left, or stack on narrow displays.
// At 200% scaling a 1080p display has 960 logical pixels. The table scrolls
// horizontally, so leave the space below the manager free for other plugins.
constexpr float kSideBySideWidth = 900;
// Height reserved below the table for the export button and path.
constexpr float kFooterHeight = 62;

constexpr ImVec4 kWarningColor{1.f, .7f, .2f, 1.f};
constexpr ImVec4 kTestHostColor{1.f, .72f, .25f, 1.f};

constexpr int kColumnCount = 6;

bool has_typed_damage(const ActorRow& row) {
    return std::any_of(row.types.begin(), row.types.end(), [](const DamageTotals& totals) {
        return totals.actual != 0 || totals.calculated != 0;
    });
}

// Fills actual/calculated damage, optional actual DPS and actual share for the current row.
void draw_amount_columns(double actual, double calculated, double total, double inverse_duration) {
    ImGui::TableNextColumn();
    ImGui::Text("%.2f", actual);
    ImGui::TableNextColumn();
    ImGui::Text("%.2f", calculated);
    if (ImGui::TableNextColumn()) {
        ImGui::Text("%.2f", actual * inverse_duration);
    }
    ImGui::TableNextColumn();
    const double share = total > 0 ? actual / total : 0;
    char label[32];
    std::snprintf(label, sizeof(label), "%.1f%%", share * 100);
    ImGui::PushStyleColor(ImGuiCol_PlotHistogram, ImVec4{.10f, .42f, .43f, 1.f});
    ImGui::ProgressBar(static_cast<float>(share), {-1, ImGui::GetTextLineHeight()}, label);
    ImGui::PopStyleColor();
}

} // namespace

void Meter::draw(const ArkFrameV1& frame, Backend* backend) {
    ImGui::SetCurrentContext(static_cast<ImGuiContext*>(frame.imgui_context));
    std::lock_guard lock(mutex_);
    if (!session_.window_open) {
        return;
    }
    const ImVec2 display = ImGui::GetIO().DisplaySize;
    if (display.x >= kSideBySideWidth) {
        ui::fitting_window_layout({(std::min)(kWindowSize.x, display.x - 516), kWindowSize.y},
                                  {500, 18});
    } else {
        const float height = std::clamp(display.y - 438, 280.f, kWindowSize.y);
        ui::fitting_window_layout({kWindowSize.x, height}, {18, 422});
    }
    if (!ImGui::Begin("干员伤害统计##ArkDamageMeter", &session_.window_open)) {
        ImGui::End();
        return;
    }
    draw_status(backend);
    ImGui::Checkbox("显示 DPS", &show_dps_);
    ImGui::SameLine();
    ImGui::SetNextItemWidth((std::min)(240.f, ImGui::GetContentRegionAvail().x));
    ImGui::InputTextWithHint("##actor", "筛选干员名称或 ID", actor_filter_, sizeof(actor_filter_));
    const double actual_total = session_.stats.total(true);
    const double calculated_total = session_.stats.total(false);
    ImGui::Text("实际扣血：%.2f    计算伤害：%.2f", actual_total, calculated_total);
    ImGui::Separator();
    draw_table(actual_total);
    draw_footer();
    ImGui::End();
}

const char* Meter::stage_display_name() const {
    const auto label = session_.stage_labels.find(session_.stats.stage);
    if (label == session_.stage_labels.end() || label->second.label.empty()) {
        return session_.stats.stage.c_str();
    }
    return label->second.label.c_str();
}

void Meter::draw_status(Backend* backend) {
    const BattleStats& stats = session_.stats;
    if (host_->test_host) {
        ImGui::TextColored(kTestHostColor, "测试宿主 / 数据回放，不是游戏实测画面");
    }
    ImGui::Text("关卡：%s   游戏时间：%.2f s   %s", stage_display_name(), stats.game_time,
                stats.ended ? "已结束" : "统计中");
    ImGui::SameLine();
    ArkBattleFrameV1 battle_frame;
    if (backend && backend->current_frame(battle_frame) && battle_frame.battle == stats.battle) {
        ImGui::Text("逻辑帧：%u", static_cast<unsigned>(battle_frame.frame));
    } else {
        ImGui::TextUnformatted("逻辑帧：--");
    }
    if (stats.partial) {
        ImGui::TextColored(kWarningColor, "仅包含加载后记录到的数据");
    }
    if (!session_.capture_error.empty()) {
        ImGui::TextColored(kWarningColor, "原生采集连接失败：%s", session_.capture_error.c_str());
        if (ImGui::Button("重新连接采集器") && backend) {
            backend->retry_requested = true;
        }
    }
    if (session_.actor_lookup_failed) {
        ImGui::TextColored(kWarningColor, "原生名称查询失败，暂显示 ID：%s",
                           session_.actor_lookup_error.c_str());
    } else if (session_.name_lookup_pending) {
        ImGui::TextDisabled("正在读取原生名称…");
    }
}

void Meter::draw_table(double actual_total) {
    constexpr ImGuiTableFlags kTableFlags = ImGuiTableFlags_RowBg | ImGuiTableFlags_BordersInnerV |
                                            ImGuiTableFlags_Resizable | ImGuiTableFlags_ScrollY |
                                            ImGuiTableFlags_ScrollX | ImGuiTableFlags_SizingStretchProp;
    const float width = (std::max)(ImGui::GetContentRegionAvail().x, show_dps_ ? 700.f : 610.f);
    if (!ImGui::BeginTable("damage", kColumnCount, kTableFlags, {0, -kFooterHeight}, width)) {
        return;
    }
    ImGui::TableSetupColumn("干员", ImGuiTableColumnFlags_WidthStretch, 1.8f);
    ImGui::TableSetupColumn("伤害类型", ImGuiTableColumnFlags_WidthStretch, .9f);
    ImGui::TableSetupColumn("实际扣血", ImGuiTableColumnFlags_WidthStretch, 1.15f);
    ImGui::TableSetupColumn("计算伤害", ImGuiTableColumnFlags_WidthStretch, 1.15f);
    ImGui::TableSetupColumn("DPS", show_dps_ ? ImGuiTableColumnFlags_None
                                           : ImGuiTableColumnFlags_Disabled, 1.f);
    ImGui::TableSetupColumn("占比", ImGuiTableColumnFlags_WidthStretch, 1.f);
    ImGui::TableSetupScrollFreeze(1, 1);
    ImGui::TableHeadersRow();
    const double duration = show_dps_ ? session_.stats.duration() : 0;
    const double inverse_duration = duration > 0 ? 1.0 / duration : 0;

    int visible = 0;
    for (const ActorRow* row : sorted_rows()) {
        const char* label = display_name(session_.actor_names, row->id);
        if (*actor_filter_ && std::string_view(label).find(actor_filter_) == std::string_view::npos &&
            row->id.find(actor_filter_) == std::string::npos) {
            continue;
        }
        ++visible;
        const bool has_types = has_typed_damage(*row);
        ImGuiTreeNodeFlags flags =
            ImGuiTreeNodeFlags_SpanAvailWidth | ImGuiTreeNodeFlags_DefaultOpen;
        if (!has_types) {
            flags |= ImGuiTreeNodeFlags_Leaf | ImGuiTreeNodeFlags_NoTreePushOnOpen;
        }
        ImGui::TableNextRow();
        ImGui::TableNextColumn();
        const bool expanded = ImGui::TreeNodeEx(row->id.c_str(), flags, "%s", label);
        if (ImGui::IsItemHovered()) {
            ImGui::SetTooltip("%s\n%s", label, row->id.c_str());
        }
        ImGui::TableNextColumn();
        ImGui::TextUnformatted("合计");
        draw_amount_columns(row->actual, row->calculated, actual_total, inverse_duration);
        if (!expanded || !has_types) {
            continue;
        }
        for (std::size_t type = 0; type < row->types.size(); ++type) {
            const DamageTotals& amount = row->types[type];
            if (amount.actual == 0 && amount.calculated == 0) {
                continue;
            }
            ImGui::TableNextRow();
            ImGui::TableNextColumn();
            ImGui::TextDisabled("  -");
            ImGui::TableNextColumn();
            ImGui::TextUnformatted(kDamageTypeNames[type]);
            draw_amount_columns(amount.actual, amount.calculated, actual_total, inverse_duration);
        }
        ImGui::TreePop();
    }
    if (!visible) {
        ImGui::TableNextColumn();
        ImGui::TextDisabled(*actor_filter_ ? "无匹配干员" : "暂无伤害");
    }
    ImGui::EndTable();
}

void Meter::draw_footer() {
    if (ImGui::Button("导出 CSV")) {
        export_csv();
    }
    if (!session_.exported_path.empty()) {
        ImGui::TextDisabled("已保存：%s", session_.exported_path.c_str());
    }
}

} // namespace ark::damage_meter
