#pragma once

#include <ark/battle.h>

namespace ark::damage_meter {

// The HP and elemental loggers can both receive the same modifier.
// Only the HP stream owns healing, even when isDamage is false.
constexpr bool accepts_modifier(bool elemental, bool counted, int type) {
    return type == ARK_DAMAGE_HEAL ? !elemental : counted;
}

} // namespace ark::damage_meter
