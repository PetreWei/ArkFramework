#include "../plugins/workspace/overlay_layout.h"
#include "../plugins/common/stage_selection.h"
#include <imgui.h>
#include <imgui_internal.h>
#include <cstdio>
#include <cstring>

namespace {
ark::workspace::WorkspaceLayout layout;
constexpr auto meter = "干员伤害统计##ArkDamageMeter";
constexpr auto content = "试验场";
constexpr auto manager = "ArkFramework 插件管理器";
const char* reply = nullptr;
std::string result;
bool ended = false;
int cursor_vertices = 0;
ImVec2 tool_min{}, tool_max{};
int tool_calls = 0;

void resource_button() {
    ++tool_calls;
    ImGui::Button("资源库");
    tool_min = ImGui::GetItemRectMin();
    tool_max = ImGui::GetItemRectMax();
}

void frame(float x = -1, float y = -1, bool down = false) {
    auto& io = ImGui::GetIO();
    io.AddMousePosEvent(x, y);
    io.AddMouseButtonEvent(0, down);
    ImGui::NewFrame();
    layout.begin();
    auto stage = ark::ui::read_stage(ended);
    if (!stage.empty()) result = stage;
    if (reply) ark::ui::answer_stage_request(reply, true);
    for (auto name : {manager, meter, "本地战斗", content}) {
        if (ImGui::Begin(name)) ImGui::TextUnformatted(name);
        ImGui::End();
    }
    auto* foreground = ImGui::GetForegroundDrawList();
    const int before = foreground->VtxBuffer.Size;
    layout.end();
    cursor_vertices = foreground->VtxBuffer.Size - before;
    ImGui::Render();
}

void settle() {
    for (int i = 0; i < 6; ++i) frame();
}

void click(float x, float y) {
    frame(x, y);
    frame(x, y, true);
    frame(x, y);
    settle();
}
} // namespace

#define CHECK(expr) do { if (!(expr)) { std::printf("FAIL %d %s\n", __LINE__, #expr); return 1; } } while (0)

int wmain() {
    ImGui::CreateContext();
    auto& io = ImGui::GetIO();
    io.IniFilename = nullptr;
    io.DisplaySize = {1920, 1080};
    unsigned char* pixels;
    int width, height;
    io.Fonts->GetTexDataAsRGBA32(&pixels, &width, &height);
    const auto original = ImGui::GetStyle();
    settle();
    frame(740, 440);
    CHECK(cursor_vertices > 0);
    frame(-1, -1);
    CHECK(cursor_vertices == 0);
    const auto left_of = [](const char* label, float right) {
        return right - ImGui::CalcTextSize(label).x - 28;
    };
    const float cursor_x = left_of("光标", io.DisplaySize.x - 18) + 18;
    const float pin_x = left_of("固定统计", cursor_x - 18) + 18;
    const float sidebar_x = left_of("侧栏", pin_x - 18) + 18;
    CHECK(ImGui::FindWindowByName(manager)->Hidden);
    CHECK(ImGui::FindWindowByName(content)->Pos.x == 10);
    click(sidebar_x, 26);
    CHECK(!ImGui::FindWindowByName(manager)->Hidden);
    click(cursor_x, 26);
    layout = {};
    settle();
    frame(740, 440);
    CHECK(cursor_vertices == 0);
    click(cursor_x, 26);
    frame(740, 440);
    CHECK(cursor_vertices > 0);
    auto* page = ImGui::FindWindowByName(content);
    auto* stats = ImGui::FindWindowByName(meter);
    CHECK(page && stats && !page->Hidden && !stats->Hidden);
    CHECK(page->Pos.x == 440 && stats->Pos.y > page->Pos.y + page->Size.y);
    const float y = stats->Pos.y - 5;
    frame(900, y);
    frame(900, y, true);
    frame(900, y - 60, true);
    settle();
    CHECK(stats->Pos.y < y - 45);
    const float adjusted = stats->Pos.y;
    click(sidebar_x, 26);
    CHECK(page->Pos.x == 10);
    CHECK(ImGui::FindWindowByName(manager)->Hidden);
    click(pin_x, 26);
    CHECK(stats->Hidden && !page->Hidden);
    layout = {};
    settle();
    CHECK(page->Pos.x == 10 && stats->Hidden);
    click(pin_x, 26);
    CHECK(!stats->Hidden && stats->Pos.y == adjusted);
    click(sidebar_x, 26);
    CHECK(page->Pos.x == 440);
    io.DisplaySize = {950, 600};
    settle();
    CHECK(page->Pos.x == 10 && stats->Hidden);
    io.DisplaySize = {1920, 1080};
    settle();
    CHECK(page->Pos.x == 440 && !stats->Hidden && stats->Pos.y == adjusted);
    constexpr auto fixture = "ARK_WAVES_1\nS\talpha\t1-7\tSample\tNormal\t0\n"
                             "A\t1\t2\t3.0\t2\t0.5\t0\te1\tExample\t0\n"
                             "S\tbeta\t1-7\tSample\tHard\t1\n"
                             "A\t1\t1\t0\t4\t1\t3\te2\tAnother\t1\n";
    ark::workspace::WaveIndex index;
    CHECK(index.parse(fixture));
    CHECK(index.stages.size() == 2 && index.stages[0].total == 2);
    CHECK(index.stages[1].first == 1 && index.stages[1].conditional && index.stages[1].branches);
    CHECK(!index.parse("ARK_WAVES_1\nA\t1\t1\t0\t5\t0\t0\tk\tx\t0\n"));
    CHECK(!index.parse(std::string(fixture) + "A\t1\t1\t0\t-2\t0\t0\tk\tx\t0\n"));
    CHECK(index.stages.size() == 2);
    CHECK(index.find_stage("BETA") == std::vector<int>{1});
    constexpr auto levels = "ARK_WAVES_2\nS\talpha\t1-7\tSample\tNormal\t0\tMain/Level_a\n"
                            "A\t1\t2\t3.0\t2\t0.5\t0\te1\tExample\t0\n"
                            "S\tbeta\t1-7\tSample\tHard\t1\tMain/Level_a\n"
                            "A\t1\t1\t0\t4\t1\t3\te2\tAnother\t1\n";
    CHECK(index.parse(levels));
    CHECK(index.find_stage("Main\\LEVEL_a.json").size() == 2);
    CHECK(index.find_stage("level_A").size() == 2);
    CHECK(index.find_stage("unknown/Level_a").empty());
    CHECK(index.find_stage("alpha") == std::vector<int>{0});
    CHECK(index.find_stage("1-7").empty());
    const auto file = std::filesystem::temp_directory_path() /
                      ("ark-waves-" + std::to_string(reinterpret_cast<uintptr_t>(&index)) + ".tsv");
    std::ofstream(file, std::ios::binary) << levels;
    CHECK(layout.load_waves(file));
    std::filesystem::remove(file);
    settle();
    const float waves_x = left_of("出兵表", io.DisplaySize.x - 18) + 18;
    click(waves_x, 26);
    auto* popup = ImGui::FindWindowByName("出兵表###WaveIndex");
    CHECK(popup && popup->Active);
    click(popup->Pos.x + 45, popup->Pos.y + 45);
    io.AddInputCharactersUTF8("1-7");
    settle();
    CHECK(popup->Active);
    reply = "Main/Level_a";
    const float locate_x = popup->Pos.x + popup->Size.x - 102;
    click(locate_x, popup->Pos.y + 45);
    CHECK(result == reply && ended);
    reply = nullptr;
    result.clear();
    click(locate_x, popup->Pos.y + 45);
    CHECK(result.empty());
    click(popup->Pos.x + popup->Size.x - 12, popup->Pos.y + 12);
    CHECK(!popup->Active);
    click(left_of("出兵表", sidebar_x), 26);
    CHECK(page->Pos.x == 10);
    click(28 + 56 + ImGui::CalcTextSize("本地战斗").x + ImGui::CalcTextSize(content).x, 26);
    CHECK(!ImGui::FindWindowByName(manager)->Hidden);
    layout = {};
    settle();
    CHECK(!ImGui::FindWindowByName(manager)->Hidden);
    layout.set_status("3366 stages / 443 operators");
    layout.set_tools(resource_button);
    for (float width : {240.f, 420.f, 760.f, 1280.f, 1920.f}) {
        io.DisplaySize = {width, 600};
        const int before = tool_calls;
        settle();
        auto* nav = ImGui::FindWindowByName(ark::ui::navigation);
        CHECK(tool_calls == before + 6 && nav);
        CHECK(tool_max.x <= nav->Pos.x + nav->Size.x);
        CHECK(tool_min.x >= nav->Pos.x && tool_max.y <= nav->Pos.y + nav->Size.y);
        CHECK(nav->Pos.y + nav->Size.y < ImGui::FindWindowByName(manager)->Pos.y);
    }
    CHECK(ImGui::GetCurrentContext()->StyleVarStack.empty());
    CHECK(std::memcmp(original.Colors, ImGui::GetStyle().Colors, sizeof(original.Colors)) == 0);
    CHECK(ImGui::GetCurrentContext()->ColorStack.empty());
    ImGui::DestroyContext();
    std::puts("PASS workspace clicks, drag, recreation and responsive layout");
    return 0;
}
