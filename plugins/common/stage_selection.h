#pragma once

#include <cstring>
#include <string>
#include <string_view>

#include <imgui.h>
#include <imgui_internal.h>

namespace ark::ui {
// The workspace draws before the meter. On request, copy just the stage label
// into host-owned ImGui storage for one frame. No service or DLL pointers cross
// the redraw boundary, including when either plugin is unloaded between frames.
constexpr char navigation[] = "##WorkspacePages";
constexpr int max_stage_bytes = 128;

inline ImGuiID stage_key() {
    return ImHashStr("ark.workspace.stage.v1");
}

inline void request_stage() {
    if (auto* nav = ImGui::FindWindowByName(navigation)) {
        nav->StateStorage.SetInt(stage_key(), ImGui::GetFrameCount());
    }
}

inline void answer_stage_request(std::string_view id, bool ended) {
    auto* window = ImGui::FindWindowByName(navigation);
    if (!window || window->LastFrameActive != ImGui::GetFrameCount()) {
        return;
    }
    auto& state = window->StateStorage;
    const auto key = stage_key();
    if (state.GetInt(key, -1) != ImGui::GetFrameCount() || id.empty() ||
        id.size() >= max_stage_bytes) {
        return;
    }
    state.SetInt(key + 1, ImGui::GetFrameCount());
    state.SetInt(key + 2, static_cast<int>(id.size()));
    state.SetBool(key + 3, ended);
    for (size_t i = 0; i < id.size(); i += sizeof(int)) {
        int bytes = 0;
        auto chunk = id.substr(i, sizeof(int));
        std::memcpy(&bytes, chunk.data(), chunk.size());
        state.SetInt(key + 4 + static_cast<unsigned>(i / sizeof(int)), bytes);
    }
}

inline std::string read_stage(bool& ended) {
    auto* nav = ImGui::FindWindowByName(navigation);
    if (!nav) {
        return {};
    }
    auto* state = &nav->StateStorage;
    const auto key = stage_key();
    int frame = ImGui::GetFrameCount() - 1;
    const int size = state->GetInt(key + 2, 0);
    if (state->GetInt(key, -1) != frame || state->GetInt(key + 1, -1) != frame || size <= 0 ||
        size >= max_stage_bytes) {
        return {};
    }
    ended = state->GetBool(key + 3);
    char buffer[max_stage_bytes]{};
    for (int i = 0; i < size; i += sizeof(int)) {
        const int bytes = state->GetInt(key + 4 + i / sizeof(int));
        std::memcpy(buffer + i, &bytes, sizeof(bytes));
    }
    return {buffer, static_cast<size_t>(size)};
}
} // namespace ark::ui
