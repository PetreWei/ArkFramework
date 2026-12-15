// Swap-chain hook installation and frame dispatch.

#include "frame_dispatcher.h"

#include <memory>
#include <string>
#include <vector>

#include <MinHook.h>

namespace ark::core {
namespace {

// Swap chains for windows smaller than this are splash screens or helper
// surfaces, not the application's main view.
constexpr LONG kMinimumClientWidth = 320;
constexpr LONG kMinimumClientHeight = 200;

constexpr uint32_t kLogInfo = 1;
constexpr uint32_t kLogError = 3;

// IDXGISwapChain vtable slots.
constexpr size_t kPresentSlot = 8;

constexpr wchar_t kProbeWindowClass[] = L"ArkFramework.DeviceProbe";
constexpr wchar_t kProbeWindowTitle[] = L"ArkFramework device probe";

HRESULT create_probe_device(const DXGI_SWAP_CHAIN_DESC& desc, D3D_DRIVER_TYPE driver,
                            IDXGISwapChain** chain, ID3D11Device** device,
                            ID3D11DeviceContext** context) {
    D3D_FEATURE_LEVEL level;
    return D3D11CreateDeviceAndSwapChain(nullptr, driver, nullptr, 0, nullptr, 0, D3D11_SDK_VERSION,
                                         &desc, chain, device, &level, context);
}

} // namespace

bool FrameDispatcher::is_application_window(const DXGI_SWAP_CHAIN_DESC& desc) {
    if (!desc.OutputWindow || !IsWindowVisible(desc.OutputWindow)) {
        return false;
    }
    DWORD process_id = 0;
    GetWindowThreadProcessId(desc.OutputWindow, &process_id);
    if (process_id != GetCurrentProcessId()) {
        return false;
    }
    RECT client{};
    GetClientRect(desc.OutputWindow, &client);
    return client.right >= kMinimumClientWidth && client.bottom >= kMinimumClientHeight;
}

FrameDispatcher* FrameDispatcher::instance_ = nullptr;

bool FrameDispatcher::initialize() {
    instance_ = this;
    return probe_swap_chain_vtable() && install_hooks();
}

// Creates a hidden window and a throwaway device purely to read the swap-chain
// vtable; the application's own swap chain shares the same implementation.
bool FrameDispatcher::probe_swap_chain_vtable() {
    WNDCLASSW window_class{};
    window_class.lpfnWndProc = DefWindowProcW;
    window_class.hInstance = GetModuleHandleW(nullptr);
    window_class.lpszClassName = kProbeWindowClass;
    RegisterClassW(&window_class);
    HWND window =
        CreateWindowExW(0, window_class.lpszClassName, kProbeWindowTitle, WS_OVERLAPPED, 0, 0, 100,
                        100, nullptr, nullptr, window_class.hInstance, nullptr);
    if (!window) {
        plugins_.log(kLogError, "Could not create D3D11 probe window");
        return false;
    }

    DXGI_SWAP_CHAIN_DESC desc{};
    desc.BufferCount = 1;
    desc.BufferDesc.Format = DXGI_FORMAT_R8G8B8A8_UNORM;
    desc.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT;
    desc.OutputWindow = window;
    desc.SampleDesc.Count = 1;
    desc.Windowed = TRUE;
    desc.SwapEffect = DXGI_SWAP_EFFECT_DISCARD;

    IDXGISwapChain* chain = nullptr;
    ID3D11Device* device = nullptr;
    ID3D11DeviceContext* context = nullptr;
    HRESULT result = create_probe_device(desc, D3D_DRIVER_TYPE_HARDWARE, &chain, &device, &context);
    if (FAILED(result)) {
        result = create_probe_device(desc, D3D_DRIVER_TYPE_WARP, &chain, &device, &context);
    }
    if (SUCCEEDED(result)) {
        void** vtable = *reinterpret_cast<void***>(chain);
        present_target_ = vtable[kPresentSlot];
    }

    if (context) {
        context->Release();
    }
    if (device) {
        device->Release();
    }
    if (chain) {
        chain->Release();
    }
    DestroyWindow(window);
    UnregisterClassW(window_class.lpszClassName, window_class.hInstance);

    if (FAILED(result)) {
        plugins_.log(kLogError,
                     "D3D11 probe failed: " + std::to_string(static_cast<unsigned long>(result)));
        return false;
    }
    return true;
}

bool FrameDispatcher::install_hooks() {
    const MH_STATUS present_status =
        MH_CreateHook(present_target_, reinterpret_cast<void*>(present_detour),
                      reinterpret_cast<void**>(&original_present_));
    if (present_status != MH_OK) {
        plugins_.log(kLogError, "Could not create Present hook");
        return false;
    }
    if (MH_EnableHook(present_target_) != MH_OK) {
        plugins_.log(kLogError, "Could not enable Present hook");
        return false;
    }
    plugins_.log(kLogInfo, "D3D11 Present hook installed");
    return true;
}

void FrameDispatcher::shutdown() {
    stopping_ = true;
    if (present_target_) {
        MH_DisableHook(present_target_);
    }
    std::lock_guard lock(mutex_);
    // Disabled trampolines intentionally stay in the pinned core DLL until
    // process exit: a thread may still be returning through one.
}

HRESULT STDMETHODCALLTYPE FrameDispatcher::present_detour(IDXGISwapChain* chain, UINT sync_interval,
                                                  UINT flags) {
    FrameDispatcher* self = instance_;
    if (!self) {
        return E_FAIL;
    }
    try {
        if (!(flags & DXGI_PRESENT_TEST)) {
            self->dispatch_frame(chain);
        }
    } catch (const std::exception& error) {
        self->plugins_.log(kLogError, std::string("FrameDispatcher: ") + error.what());
    }
    return self->original_present_(chain, sync_interval, flags);
}

void FrameDispatcher::dispatch_frame(IDXGISwapChain* chain) {
    std::lock_guard lock(mutex_);
    if (stopping_) {
        return;
    }
    DXGI_SWAP_CHAIN_DESC desc{};
    if (FAILED(chain->GetDesc(&desc)) || !is_application_window(desc)) return;
    const auto now = std::chrono::steady_clock::now();
    ArkFrameV1 frame;
    frame.delta_time = last_frame_ == std::chrono::steady_clock::time_point{}
        ? 1.0 / 60 : std::chrono::duration<double>(now - last_frame_).count();
    last_frame_ = now;
    plugins_.dispatch(CallbackKind::Frame, frame);
    rendered_ = true;
}
} // namespace ark::core
