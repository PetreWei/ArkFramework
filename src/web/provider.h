#pragma once
#include <ark/workspace.h>
#include <stdexcept>

namespace ark::web {
struct IncompatibleProvider final : std::runtime_error {
    IncompatibleProvider() : std::runtime_error("Incompatible workspace companion") {}
};
}
