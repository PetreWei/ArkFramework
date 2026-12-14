#pragma once

#include "grid.h"

#include <string>
#include <vector>

namespace ark::workspace {

class WorkspaceLayout {
public:
    void begin();
    void end();

private:
    enum class Kind { Manager, Launcher, Meter, Content };
    struct Page {
        unsigned id;
        Kind kind;
        std::string label;
    };
    static void place(void* state, const char* name, bool*& open, int& flags);
    bool tab(Kind kind) const;
    void draw_tabs();
    void draw_divider();

    Grid grid_;
    std::vector<Page> pages_, seen_;
    unsigned selected_ = 0;
    unsigned pending_ = 0;
    bool sidebar_ = true;
    bool pin_ = true;
    float fraction_ = .34f;
};

} // namespace ark::workspace
