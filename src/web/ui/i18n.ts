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
  if(e.variant==="突袭" || e.id.endsWith("#f#"))return t("突袭","Challenge")
  if(e.variant==="六星" || e.id.endsWith("#s#"))return t("六星","Six-star")
  if(e.variant==="磨难" || e.id.startsWith("tough_"))return t("磨难","Adverse")
  return t("普通","Normal")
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
