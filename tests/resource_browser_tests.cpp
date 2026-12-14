#include <windows.h>
#include <ark/plugin.h>
#include <ark/workspace.h>
#include <ark/resources.h>
#include <imgui.h>
#include <imgui_internal.h>
#include <cstdio>
#include <cstring>

namespace {
const ArkWorkspaceV1* workspace;
const ArkResourcesV1* resources;
bool provide(void*, const char* name, uint32_t abi, const void* table, size_t size) {
    if (!std::strcmp(name,kWorkspaceService) && abi == kWorkspaceAbi && size == sizeof(ArkWorkspaceV1))
        workspace = static_cast<const ArkWorkspaceV1*>(table);
    else if (!std::strcmp(name,kResourceService) && abi == kResourceAbi && size == sizeof(ArkResourcesV1))
        resources = static_cast<const ArkResourcesV1*>(table);
    else return false;
    return true;
}
void frame(float x = -1, float y = -1, bool down = false) {
    auto& io = ImGui::GetIO();
    io.AddMousePosEvent(x,y);
    io.AddMouseButtonEvent(0,down);
    ImGui::NewFrame();
    workspace->begin();
    workspace->end();
    ImGui::Render();
}
} // namespace

#define CHECK(x) do { if (!(x)) { std::printf("Failure at %d: %s (%lu)\n",__LINE__,#x,GetLastError());return 1;} } while(false)
int main(int argc, char** argv) {
    CHECK(argc == 3);
    ImGui::CreateContext();
    auto& io = ImGui::GetIO();
    io.IniFilename = nullptr;
    io.DisplaySize = {1280,720};
    unsigned char* pixels;
    int w,h;
    io.Fonts->GetTexDataAsRGBA32(&pixels,&w,&h);
    ArkPluginApiV1 host{};
    host.size = sizeof(host);
    host.abi_version = ARK_ABI_VERSION;
    host.imgui_version = IMGUI_VERSION_NUM;
    host.test_host = 1;
    host.root_directory = argv[2];
    host.provide_service = provide;
    host.log = [](void*,uint32_t,const char* text) { std::puts(text); };
    for (int i = 0; i < 2; ++i) {
        HMODULE dll = LoadLibraryA(argv[1]);
        CHECK(dll);
        auto init = reinterpret_cast<ArkPluginInitialize>(GetProcAddress(dll,"ark_plugin_initialize"));
        auto stop = reinterpret_cast<ArkPluginShutdown>(GetProcAddress(dll,"ark_plugin_shutdown"));
        CHECK(init && stop && init(&host) && workspace && resources);
        for (int j = 0; j < 4; ++j) frame();
        auto* nav = ImGui::FindWindowByName("##WorkspacePages");
        CHECK(nav && nav->Active);
        // The resource button is the last control on the right.
        const float x = nav->DC.CursorMaxPos.x - 15;
        const float y = nav->Pos.y + nav->Size.y * .5f;
        frame(x,y);
        frame(x,y,true);
        frame(x,y);
        for (int j = 0; j < 4; ++j) frame();
        auto* modal = ImGui::FindWindowByName("本地资源库###ResourceBrowser");
        CHECK(modal && modal->Active);
        std::printf("resources %u/%u, vertices %d\n", resources->stage_count, resources->character_count,
                    ImGui::GetDrawData()->TotalVtxCount);
        // Switch to the stage listing without leaving the dialog.
        if (resources->stage_count) {
            const auto origin = modal->Pos;
            const float tx = origin.x + 69, ty = origin.y + 42;
            frame(tx,ty);
            frame(tx,ty,true);
            frame(tx,ty);
            frame();
            CHECK(modal->Active && ImGui::GetCurrentContext()->LastActiveId == modal->GetID("关卡"));
        }
        ImGui::ClosePopupToLevel(0,true);
        frame();
        CHECK(stop());
        workspace = nullptr;
        resources = nullptr;
        CHECK(FreeLibrary(dll));
    }
    ImGui::DestroyContext();
}
