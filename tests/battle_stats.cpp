#include <ark/damage_stats.h>
#include <limits>

using namespace ark::damage_meter;

int main() {
    BattleStats stats;
    ArkEventV1 e{};
    e.kind = ARK_BATTLE_START;
    e.sequence = 10;
    if (stats.consume(e).kind != AppliedEvent::Started) return 1;

    e.actor_id[0] = 'A';
    e.kind = ARK_DAMAGE;
    e.damage_type = ARK_DAMAGE_HEAL;
    e.actual_damage = -80;
    e.sequence = 11;
    const auto heal = stats.consume(e);
    if (heal.kind != AppliedEvent::Healing || heal.amount != 80 || stats.total(true)) return 2;
    if (stats.consume(e).kind != AppliedEvent::Ignored || stats.rows.at("A").healing != 80) return 3;

    e.sequence = 0;
    e.damage_type = ARK_DAMAGE_TRUE;
    e.actual_damage = 35;
    const auto hit = stats.consume(e);
    if (hit.kind != AppliedEvent::Damage || hit.amount != 35 || stats.sequence != 11) return 4;
    e.sequence = 10;
    e.kind = ARK_BATTLE_START;
    if (stats.consume(e).kind != AppliedEvent::Ignored || stats.total(true) != 35) return 5;
    e.sequence = 12;
    e.kind = ARK_DAMAGE;
    e.actual_damage = std::numeric_limits<double>::infinity();
    if (stats.consume(e).kind != AppliedEvent::Ignored || stats.total(true) != 35) return 6;
    e.sequence = 13;
    e.kind = ARK_BATTLE_START;
    return stats.consume(e).kind == AppliedEvent::Started && stats.rows.empty() ? 0 : 7;
}
