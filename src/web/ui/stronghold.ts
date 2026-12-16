import type {Stage} from "./stages"

// Localized display metadata only. A battlefield can host several protocol modes.
type Names=[string,string,string,string,string]
const titles:Record<string,Names>={
  act1vautochess:["卫戍协议","衛戍協議","Stronghold Protocol","堅守協定","위수 협의"],
  act1autochess:["卫戍协议：盟约 #1","衛戍協議：盟約 #1","Stronghold Protocol: Alliance #1","堅守協定：盟約 #1","위수 협의: 맹약 #1"],
  act2autochess:["卫戍协议：盟约 #2","衛戍協議：盟約 #2","Stronghold Protocol: Alliance #2","堅守協定：盟約 #2","위수 협의: 맹약 #2"],
  act3autochess:["卫戍协议：规程","衛戍協議：規程","Stronghold Protocol: Regulation","堅守協定：規程","위수 협의: 규정"]
}
const factions:Names[]=[
  ["卡西米尔骑士团","卡西米爾騎士團","Kazimierz Knights","カジミエーシュ騎士団","카시미어 기사단"],
  ["萨卡兹佣兵","薩卡茲傭兵","Sarkaz Mercenaries","サルカズ傭兵","살카즈 용병"],
  ["寻路者","尋路者","Pathfinders","道を尋ねる者","길을 찾는 자"],
  ["囚犯集群","囚犯集群","Prisoners","囚人集団","죄수 집단"],
  ["冰原武装","冰原武裝","Icefield Forces","氷原部隊","빙원 부대"]
]
// Indexed by the h07 and h08 encounter suffixes in battleDataDict.
const bosses=[
  ["enemy_9013_acstmk","enemy_9017_achunt","enemy_9021_acduml","enemy_1521_dslily","enemy_2016_csphtm",
   "enemy_1559_vtlionk","enemy_2054_smdeer","enemy_9029_acfnc","enemy_9035_acspider","enemy_9037_aceel","enemy_2124_dyjsfg"],
  ["enemy_9013_acstmk_2","enemy_9017_achunt_2","enemy_9021_acduml_2","enemy_9029_acfnc","enemy_9035_acspider","enemy_9037_aceel"]
]
const supplements:Record<string,Names>={
  enemy_9029_acfnc:["假想敌：械","假想敵：械","OpFor: Machine","仮想敵：機械","가상 적: 기계"],
  enemy_9035_acspider:["假想敌：茧","假想敵：繭","OpFor: Cocoon","仮想敵：繭","가상 적: 고치"],
  enemy_9037_aceel:["假想敌：鳍","假想敵：鰭","OpFor: Fin","仮想敵：鰭","가상 적: 지느러미"]
}

export function stronghold(s:Stage,locale:string,enemy:(id:string)=>string|undefined){
  const i=["zh-CN","zh-TW","en","ja","ko"].indexOf(locale)
  const zone=s.zone||""
  const area=titles[zone]?.[i]
  if(!area)return s
  const label=(code:string,name="")=>({...s,area,code,name,familyKey:s.id})
  const key=s.id.replace(/^map_act\d+v?autochess_/,"").replace(/^act\d+v?autochess_/,"")
  const round=["回合","回合","Round","ラウンド","라운드"][i]
  const board=["战场","戰場","Battlefield","戦場","전장"][i]
  const training=["教学","教學","Training","訓練","훈련"][i]
  const field=key.match(/^m(\d+)(?:_sub_(\d+))?$/)
  if(field){
    const index=Number(field[1])
    if(zone==="act1vautochess" && index<=5){
      const code=index===1?"AC-TR-1":index===2?"AC-1":"AC-2"
      const name=[["入门协议","入門協議","Entry Protocol","入門協定","입문 협의"],
        ["原型协议","原型協議","Protocol Prototype","原型協定","원형 협의"],
        ["核心协议","核心協議","Core Protocol","コア協定","핵심 협의"]][Math.min(index,3)-1][i]
      return label(code+(index>2?" · #"+String(index-1).padStart(2,"0"):""),name)
    }
    const number=zone==="act2autochess"?index+4:index
    const section=field[2]?["分区","分區","Section","区画","구역"][i]+" "+Number(field[2]):""
    return label(board+" #"+String(number).padStart(2,"0")+(section?" · "+section:""))
  }
  const wave=key.match(/^(\d+)-(e?\d+)$/)
  if(wave)return label(factions[Number(wave[1])-1]?.[i]+" · "+round+" "+wave[2].toUpperCase())
  const encounter=key.match(/^h0([78])_(\d+)(_s)?$/)
  const party=(solo:boolean)=>solo?["单人","單人","Solo","ソロ","싱글"][i]:["多人","多人","Multiplayer","マルチ","멀티"][i]
  if(encounter){
    const id=bosses[Number(encounter[1])-7][Number(encounter[2])-1]
    const type=encounter[1]==="7"?["领袖","領袖","Boss","ボス","보스"][i]:["最终领袖","最終領袖","Final boss","最終ボス","최종 보스"][i]
    const name=(id && (enemy(id)||supplements[id]?.[i]))||"#"+encounter[2]
    return label(type+" · "+party(!!encounter[3])+" · "+name)
  }
  if(/^tr\d+$/.test(key))return label(training+" · "+round+" "+Number(key.slice(2)))
  if(/^h?\d+$/.test(key))return label(round+" "+(key.startsWith("h")?Number(key.slice(1))+7:Number(key)))
  if(key.startsWith("escaped_"))return label(["退出","退出","Withdrawal","離脱","이탈"][i]+" · "+party(key.endsWith("single")))
  if(key==="autochess_enemy_data")return label(["敌方资料","敵方資料","Enemy data","敵情報","적 정보"][i])
  return {...s,area}
}
