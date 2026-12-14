#include "../plugins/workspace/grid.h"

#include <cmath>
#include <cstdio>
#include <cstdlib>

using namespace ark::workspace;

static void check(bool ok) {
    if (!ok) std::abort();
}

int wmain() {
    check(!arrange(1099, 1080, true, true, true, .33f).sidebar);
    check(!arrange(1920, 569, true, true, true, .33f).sidebar);
    check(!arrange(1920, 887, true, true, true, .33f).split);
    check(arrange(1920, 888, true, true, true, .33f).split);
    check(!arrange(759, 1080, false, true, true, .33f).split);
    for (float w : {480.f, 760.f, 1100.f, 1280.f, 1920.f, 3840.f}) {
        for (float h : {320.f, 570.f, 888.f, 1040.f, 2160.f}) {
            for (int mode = 0; mode < 8; ++mode) {
                for (float fraction : {-1.f, .33f, .8f, 2.f}) {
                    auto g = arrange(w, h, mode & 1, mode & 2, mode & 4, fraction);
                    check(g.page.x + g.page.w == w - gap);
                    check(g.page.y == g.navigation.y + g.navigation.h + gap);
                    if (g.sidebar) {
                        check((mode & 1) && g.manager.x + g.manager.w + gap == g.page.x);
                        const float bottom = g.manager.y + g.manager.h;
                        if (mode & 2) {
                            check(bottom + gap == g.launcher.y);
                            check(g.launcher.y + g.launcher.h == h - gap);
                        } else check(bottom == h - gap);
                    } else check(g.page.x == gap);
                    if (g.split) {
                        check((mode & 4) && g.page.h >= min_page && g.meter.h >= min_meter);
                        check(g.page.y + g.page.h == g.divider.y);
                        check(g.divider.y + g.divider.h == g.meter.y);
                    }
                    const auto last = g.split ? g.meter : g.page;
                    check(std::abs(last.y + last.h - h + gap) < .001f);
                }
            }
        }
    }
    std::puts("PASS workspace grid (960 layouts and breakpoint checks)");
    return 0;
}
