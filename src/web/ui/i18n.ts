import {messages} from "./messages"
import {preferences} from "./stores"
import type {Stage} from "./stages"

export const languages={"zh-CN":"简体中文","zh-TW":"繁體中文",en:"English",ja:"日本語",ko:"한국어"}
export function t(zh:string,english:string) {
  const lang=preferences.locale
  if(lang==="zh-CN")return zh
  if(lang==="en")return english
  return messages[zh]?.[lang==="zh-TW"?0:lang==="ja"?1:2] || english
}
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
  if(e.category==="BOSS_RUSH") {
    if(e.id.includes("_tm"))return t("定向试炼","Orientation")
    if(e.id.includes("_ex"))return t("恢宏试炼","Spectacular")
    if(e.id.includes("_fin"))return t("最终试炼","Ultimate")
  }
  if(e.variant==="突袭" || e.id.endsWith("#f#"))return t("突袭","Challenge")
  if(e.variant==="六星" || /#s#?$/.test(e.id))return t("六星","Six-star")
  if(e.variant==="磨难" || e.id.startsWith("tough_") || (e.category==="CLIMB_TOWER" && e.id.endsWith("_ex")))return t("磨难","Adverse")
  return t("普通","Normal")
}

export const categories: Record<string,[string,string]> = {
  MAIN: ["主题曲", "Main Theme"],
  INTERMEZZI: ["插曲", "Intermezzi"],
  SIDE: ["别传", "Side Stories"],
  DAILY: ["资源收集", "Supplies"],
  CAMPAIGN: ["剿灭作战", "Annihilation"],
  CLIMB_TOWER: ["保全派驻", "SSS"],
  ROGUELIKE: ["集成战略", "Integrated Strategies"],
  CRISIS: ["危机合约", "Contingency Contract"],
  STORY: ["悖论模拟", "Paradox Simulation"],
  BOSS_RUSH: ["引航者试炼", "Trials for Navigator"],
  SANDBOX: ["生息演算", "Reclamation Algorithm"],
  OTHER: ["其他", "Other"],
};
