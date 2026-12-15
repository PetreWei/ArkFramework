import {preferences} from "./stores"
import type {Stage} from "./stages"

export const t = (zh:string, english:string) => (preferences.en ? english : zh);
export const roles: Record<string,[string,string]> = {
  PIONEER: ["先锋", "Vanguard"],
  WARRIOR: ["近卫", "Guard"],
  TANK: ["重装", "Defender"],
  SNIPER: ["狙击", "Sniper"],
  CASTER: ["术师", "Caster"],
  MEDIC: ["医疗", "Medic"],
  SUPPORT: ["辅助", "Supporter"],
  SPECIAL: ["特种", "Specialist"],
};

export function kind(e:Stage) {
  if (e.variant)
    return preferences.en
      ? { 普通: "Normal", 磨难: "Adverse", 六星: "Six-star", 突袭: "Challenge" }[e.variant as "普通"|"磨难"|"六星"|"突袭"] || e.variant
      : e.variant;
  return e.id.endsWith("#f#")
    ? t("突袭", "Challenge")
    : e.id.endsWith("#s#")
      ? t("六星", "Six-star")
      : e.id.startsWith("tough_")
        ? t("磨难", "Adverse")
        : t("普通", "Normal");
}

export const categories: Record<string,[string,string]> = {
  MAIN: ["主题曲", "Main Theme"],
  INTERMEZZI: ["插曲", "Intermezzi"],
  SIDE: ["别传", "Side Stories"],
  VIGNETTE: ["故事集", "Vignettes"],
  SUB: ["支线", "Side"],
  ACTIVITY: ["活动关卡", "Events"],
  DAILY: ["资源收集", "Supplies"],
  CAMPAIGN: ["剿灭作战", "Annihilation"],
  CLIMB_TOWER: ["保全派驻", "SSS"],
  GUIDE: ["教学", "Tutorial"],
};
