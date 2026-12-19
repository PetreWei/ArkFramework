import {messages} from "./messages"
import {preferences} from "../app/stores"
import type {Stage} from "../operation/stage/stageCatalog"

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

export function difficultyKey(e:Stage) {
  if(e.category==="COOP" && e.id.startsWith("act2multi_")){
    if(e.code.startsWith("IG-TR-"))return "training"
    if(e.code.startsWith("IG-S-"))return "expert"
    if(/^IG-(EX-|DF-[456]$|OR-2$)/.test(e.code))return "advanced"
    return "beginner"
  }
  if(e.category==="ROGUELIKE")return e.variant==="emergency" ? "challenge" : "normal"
  if(e.category==="BOSS_RUSH"){
    if(e.id.includes("_tm"))return "orientation"
    if(e.id.includes("_ex"))return "spectacular"
    if(e.id.includes("_fin"))return "ultimate"
    return "normal"
  }
  if(e.category==="CLIMB_TOWER")return e.id.endsWith("_ex") ? "emergencySupply" : "normal"
  if(e.category==="MAIN" && (/^hard_/.test(e.id) || /^H\d+-/.test(e.code)))return "extreme"
  if(e.variant==="突袭" || e.id.endsWith("#f#"))return "challenge"
  if(e.variant==="六星" || /#s#?$/.test(e.id))return e.category==="MAIN" ? "hazard" : "sixStar"
  if(e.variant==="磨难" || e.id.startsWith("tough_"))return "adverse"
  if(e.variant==="easy" || e.variant==="emergency" || /^R[0-9]+$/.test(e.variant||""))return "special"
  return "normal"
}

export function kind(e:Stage) {
  if(e.category==="CLIMB_TOWER" && !e.id.startsWith("lt_tr_")){
    return difficultyKey(e)==="emergencySupply" ? t("应急","Emergency") : t("标准","Standard")
  }
  if(e.preview && /^R[0-9]+$/.test(e.variant||""))return e.variant!
  if(e.variant==="easy")return t("剧情体验","Story")
  if(e.variant==="emergency" && e.category!=="ROGUELIKE")return t("紧急作战","Emergency")
  switch(difficultyKey(e)){
    case "training":return t("训练场","Training")
    case "beginner":return t("初级赛","Beginner")
    case "advanced":return t("高级赛","Advanced")
    case "expert":return t("特级赛","Expert")
    case "orientation":return t("定向","Orientation")
    case "spectacular":return t("恢弘","Spectacular")
    case "ultimate":return t("最终","Ultimate")
    case "challenge":return t("突袭","Challenge")
    case "extreme":return t("绝境","Extreme")
    case "hazard":return t("险地","Adverse")
    case "adverse":return t("磨难","Adverse")
    case "sixStar":return t("六星","Six-star")
    default:return t("普通","Normal")
  }
}

export const categories: Record<string,[string,string]> = {
  MAIN: ["主题曲", "Main Theme"],
  INTERMEZZI: ["插曲", "Intermezzi"],
  SIDE: ["别传", "Side Stories"],
  VIGNETTE: ["故事集", "Vignettes"],
  DAILY: ["资源收集", "Supplies"],
  CAMPAIGN: ["剿灭作战", "Annihilation"],
  CLIMB_TOWER: ["保全派驻", "Stationary Security Service"],
  ROGUELIKE: ["集成战略", "Integrated Strategies"],
  SANDBOX: ["生息演算", "Reclamation Algorithm"],
  HOLO: ["全息作战矩阵", "Holographic Combat Matrix"],
  CRISIS: ["危机合约", "Contingency Contract"],
  VECTOR: ["矢量突破", "Vector Breakthrough"],
  BOSS_RUSH: ["引航者试炼", "Trials for Navigator"],
  COOP: ["促融共竞", "Icebreaker Games"],
  DUEL: ["争锋频道", "Showdown Channel"],
  AUTOCHESS: ["卫戍协议", "Stronghold Protocol"],
  MUSEUM: ["视相博物馆", "Visual Museum"],
  STORY: ["悖论模拟", "Paradox Simulation"],
  TRAINING: ["训练场", "Training Grounds"],
  APRIL: ["四月辑录", "April Compile"],
  MULTI: ["多维合作", "Multivariate Cooperation"],
  LOCK: ["联锁竞赛", "Interlocking Competition"],
  DESIGN: ["纷争演绎", "Design of Strife"],
  HALFIDLE: ["次生预案", "Contingency Plan"],
  FOOTBALL: ["阵地足球锦标", "Football Championship"],
  EXHIBITION: ["奇象巡展", "Traveling Exhibition"],
  PHOTO: ["逐影集趣", "Photo Hunt"],
};
