#pragma once

// The core leases this service only for synchronous desktop UI construction.
// Both callbacks run on the render thread with the shared ImGui context current.
struct ArkWorkspaceV1 {
    void (*begin)();
    void (*end)();
};

inline constexpr char kWorkspaceService[] = "ark.workspace";
inline constexpr unsigned kWorkspaceAbi = 1;
