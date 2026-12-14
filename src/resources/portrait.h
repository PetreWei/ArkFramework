#pragma once
#include <array>
#include <vector>

namespace ark::resources {
struct Portrait {
    static constexpr int side = 80;
    std::array<unsigned, side * side> rgba{};
    bool decode(std::vector<unsigned char>& png);
};

} // namespace ark::resources
