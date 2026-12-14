#pragma once

#include <algorithm>

namespace ark::workspace {

struct Rect {
    float x, y, w, h;
};

struct Grid {
    Rect manager{}, launcher{}, navigation{}, page{}, divider{}, meter{};
    bool sidebar = false;
    bool split = false;
};

inline constexpr float gap = 10;
inline constexpr float nav_height = 48;
inline constexpr float min_page = 540;
inline constexpr float min_meter = 260;

inline bool can_show_sidebar(float width, float height) {
    return width >= 1100 && height >= 570;
}

// Dimensions are logical ImGui units, after the host applies the user's scale.
inline Grid arrange(float width, float height, bool sidebar, bool launcher,
                    bool split, float meter_fraction, float header = nav_height) {
    Grid g;
    g.sidebar = sidebar && can_show_sidebar(width, height);
    const float inner = (std::max)(32.f, height - 2 * gap);
    float x = gap;
    if (g.sidebar) {
        const float w = std::clamp(width * .24f, 340.f, 420.f);
        g.manager = {gap, gap, w, inner};
        if (launcher) {
            constexpr float h = 158;
            g.manager.h -= h + gap;
            g.launcher = {gap, height - gap - h, w, h};
        }
        x += w + gap;
    }
    const float w = (std::max)(32.f, width - x - gap);
    g.navigation = {x, gap, w, header};
    g.page = {x, 2 * gap + header, w, (std::max)(32.f, inner - header - gap)};
    g.split = split && w >= 740 && g.page.h >= min_page + gap + min_meter;
    if (g.split) {
        const float available = g.page.h - gap;
        const float h = std::clamp(available * meter_fraction, min_meter, available - min_page);
        g.page.h = available - h;
        g.divider = {x, g.page.y + g.page.h, w, gap};
        g.meter = {x, g.divider.y + gap, w, h};
    }
    return g;
}
} // namespace ark::workspace
