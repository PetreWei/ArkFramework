#include <ark/portrait_gpu.h>
#include <cstdio>
#define CHECK(x)                                                                                             \
    do {                                                                                                     \
        if (!(x)) {                                                                                          \
            std::printf("failed line %d\\n", __LINE__);                                                      \
            return 1;                                                                                        \
        }                                                                                                    \
    } while (0)
int main() {
    ID3D11Device *device = nullptr;
    CHECK(SUCCEEDED(D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_WARP, nullptr, 0, nullptr, 0,
                                      D3D11_SDK_VERSION, &device, nullptr, nullptr)));
    ImGui::CreateContext();
    auto &io = ImGui::GetIO();
    io.DisplaySize = {400, 300};
    io.IniFilename = nullptr;
    unsigned char *data;
    int w, h;
    io.Fonts->GetTexDataAsRGBA32(&data, &w, &h);
    io.BackendRendererName = "imgui_impl_dx11";
    ark::ui::PortraitTexture tile;
    unsigned pixels[4]{0xffffffff, 0xff000000, 0xff000000, 0xffffffff};
    for (int pass = 0; pass < 3; ++pass) {
        ID3D11Texture2D *tex = nullptr;
        D3D11_TEXTURE2D_DESC desc{
            2, 2, 1, 1, DXGI_FORMAT_R8G8B8A8_UNORM, {1, 0}, D3D11_USAGE_DEFAULT, D3D11_BIND_SHADER_RESOURCE,
            0, 0};
        CHECK(SUCCEEDED(device->CreateTexture2D(&desc, nullptr, &tex)));
        ID3D11ShaderResourceView *font = nullptr;
        CHECK(SUCCEEDED(device->CreateShaderResourceView(tex, nullptr, &font)));
        tex->Release();
        io.Fonts->SetTexID(reinterpret_cast<ImTextureID>(font));
        ImTextureID previous = 0;
        for (int j = 0; j < 5; ++j) {
            ImGui::NewFrame();
            auto *dl = ImGui::GetForegroundDrawList();
            CHECK(tile.draw(dl, {0, 0}, {80, 80}, pixels, 2, 0));
            CHECK(dl->VtxBuffer.Size == 4);
            ImGui::Render();
            auto id = dl->CmdBuffer[0].GetTexID();
            CHECK(id && (!previous || id == previous));
            previous = id;
            auto *srv = reinterpret_cast<ID3D11ShaderResourceView *>(id);
            D3D11_SHADER_RESOURCE_VIEW_DESC view{};
            srv->GetDesc(&view);
            CHECK(view.Format == DXGI_FORMAT_R8G8B8A8_UNORM);
        }
        io.Fonts->SetTexID(0);
        font->Release();
    }
    ImGui::DestroyContext();
    CHECK(device->Release() == 0);
    return 0;
}
