#pragma once
#include <imgui.h>
#include <d3d11.h>
#include <cstring>
#include <cstdint>

namespace ark::ui {
// One small immutable SRV per visible/cache slot. Anchor it to the backend's
// font SRV, not to plugin globals: ImGui consumes draw commands after the
// plugin callback has returned and the plugin can be unloaded in between.
// The DX11 backend destroys these references with its font/device objects.
class PortraitTexture {
    ID3D11ShaderResourceView *font_ = nullptr; // comparison only
    uint64_t checksum_ = 0;

  public:
    bool draw(ImDrawList *list, ImVec2 lo, ImVec2 hi, const unsigned *pixels, unsigned side, unsigned slot) {
        auto &io = ImGui::GetIO();
        if (!io.BackendRendererName || std::strcmp(io.BackendRendererName, "imgui_impl_dx11") ||
            !io.Fonts->TexID || !pixels || !side || side > 256 || slot > 128)
            return false;
        auto *font = reinterpret_cast<ID3D11ShaderResourceView *>(io.Fonts->TexID);
        const GUID key{0x59dd3c70, 0x8e31, 0x45fe, {0x84, 0xde, 0x12, 0x31, 0x82, 0x76, 0x24, BYTE(slot)}};
        const GUID fingerprint{0xbb344846, 0x72b6, 0x4d5e, {0xb4, 0x38, 0x67, 0xf1, 0x40, 0xc2, 0x58, 0x24}};
        if (!checksum_) {
            checksum_ = 14695981039346656037ull;
            for (unsigned i = 0; i < side * side; ++i)
                checksum_ = (checksum_ ^ pixels[i]) * 1099511628211ull;
        }
        ID3D11ShaderResourceView *view = nullptr;
        UINT n = sizeof(view);
        if (font_ == font && SUCCEEDED(font->GetPrivateData(key, &n, &view)) && view) {
            uint64_t hash = 0;
            n = sizeof(hash);
            if (FAILED(view->GetPrivateData(fingerprint, &n, &hash)) || hash != checksum_) {
                view->Release();
                view = nullptr;
            }
        }
        if (!view) {
            ID3D11Device *device = nullptr;
            font->GetDevice(&device);
            if (!device)
                return false;
            D3D11_TEXTURE2D_DESC desc{};
            desc.Width = desc.Height = side;
            desc.MipLevels = desc.ArraySize = desc.SampleDesc.Count = 1;
            desc.Format = DXGI_FORMAT_R8G8B8A8_UNORM;
            desc.Usage = D3D11_USAGE_IMMUTABLE;
            desc.BindFlags = D3D11_BIND_SHADER_RESOURCE;
            D3D11_SUBRESOURCE_DATA data{pixels, side * 4, 0};
            ID3D11Texture2D *texture = nullptr;
            if (SUCCEEDED(device->CreateTexture2D(&desc, &data, &texture))) {
                device->CreateShaderResourceView(texture, nullptr, &view);
                texture->Release();
            }
            device->Release();
            if (!view)
                return false;
            if (FAILED(view->SetPrivateData(fingerprint, sizeof(checksum_), &checksum_)) ||
                FAILED(font->SetPrivateDataInterface(key, view))) {
                view->Release();
                return false;
            }
            font_ = font;
        }
        list->AddImage(reinterpret_cast<ImTextureID>(view), lo, hi);
        view->Release();
        return true;
    }
};
} // namespace ark::ui
