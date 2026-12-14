#pragma once

#include <string>
#include <vector>

namespace ark::workspace {

class WorkspaceLayout {
public:
    void begin();
    void end();

private:
    struct Page {
        unsigned id;
        std::string label;
    };
    static void place(void* state, const char* name, bool*& open, int& flags);
    std::vector<Page> pages_, seen_;
    unsigned selected_ = 0;
    bool wide_ = false;
    bool launcher_ = false;
    bool saw_launcher_ = false;
    float left_ = 0;
    float top_ = 0;
};

} // namespace ark::workspace
