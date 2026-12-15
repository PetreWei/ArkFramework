#pragma once

#include <d3d11.h>
#include <dxgi.h>

#include <atomic>
#include <chrono>
#include <mutex>

#include "plugin_manager.h"

namespace ark::core {

// Dispatch frame callbacks without creating windows or rendering UI.
class FrameDispatcher {
public:
    explicit FrameDispatcher(PluginManager& plugins) : plugins_(plugins) {}
    bool initialize();

    // Disables the hook. The trampoline stays alive in
    // the pinned core DLL until process exit.
    void shutdown();

    bool rendered() const { return rendered_; }

private:
    using PresentFn = HRESULT(STDMETHODCALLTYPE*)(IDXGISwapChain*, UINT, UINT);
    // Hook detours (frame_dispatcher.cpp).
    static HRESULT STDMETHODCALLTYPE present_detour(IDXGISwapChain* chain, UINT sync_interval,
                                                    UINT flags);
    bool probe_swap_chain_vtable();
    bool install_hooks();
    void dispatch_frame(IDXGISwapChain* chain);
    static bool is_application_window(const DXGI_SWAP_CHAIN_DESC& desc);
    static FrameDispatcher* instance_;

    PluginManager& plugins_;
    std::recursive_mutex mutex_;

    PresentFn original_present_ = nullptr;
    void* present_target_ = nullptr;

    std::chrono::steady_clock::time_point last_frame_{};
    std::atomic<bool> stopping_{false};
    std::atomic<bool> rendered_{false};
};

} // namespace ark::core
