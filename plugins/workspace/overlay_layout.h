#pragma once

#include "grid.h"
#include "wave_index.h"

#include <string>
#include <vector>

namespace ark::workspace {

class WorkspaceLayout {
public:
    void begin();
    void end();
    void set_tools(void (*draw)()) { tools_ = draw; }
    void set_status(const std::string& text) { status_ = text; }
    bool load_waves(const std::filesystem::path& path) { return waves_.load(path); }

private:
    enum class Kind { Manager, Launcher, Meter, Content };
    struct Page {
        unsigned id;
        Kind kind;
        std::string label;
    };
    static void place(void* state, const char* name, bool*& open, int& flags);
    bool tab(Kind kind) const;
    void draw_tabs(float width);
    void draw_navigation(bool can_pin);
    void (*tools_)() = nullptr;
    std::string status_;
    void draw_divider();
    void draw_waves();
    WaveIndex waves_;
    char search_[128]{};
    int stage_ = 0;
    bool locating_ = false;
    std::vector<int> candidates_;
    std::string location_;

    Grid grid_;
    std::vector<Page> pages_, seen_;
    unsigned selected_ = 0;
    unsigned pending_ = 0;
    bool sidebar_ = false;
    bool pointer_ = true;
    bool pin_ = true;
    float fraction_ = .34f;
};

} // namespace ark::workspace
