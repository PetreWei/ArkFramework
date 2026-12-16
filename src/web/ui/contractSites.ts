// File-only C.C. maps have no display labels in stage_table. Keys follow the
// level filenames, including repeated sites in the original and Battleplan packs.
// https://prts.wiki/w/%E5%85%B3%E5%8D%A1%E4%B8%80%E8%A7%88/%E6%B4%BB%E5%8A%A8%E5%85%B3%E5%8D%A1
// https://arknights.wiki.gg/wiki/Operation/Contingency_Contract
type Names = [string,string,string,string,string]
const groups:Record<string,Names>={
  act5d1:["危机合约","危機合約","Contingency Contract","危機契約","위기 협약"],
  rune:["经典赛季","經典賽季","Classic","旧シーズン","클래식"],
  act38rune:["尖灭测试作战","尖滅測試作戰","Pinch-Out","尖滅試験作戦","첨멸 실험 작전"],
  crisis:["作战计划","作戰計畫","Battleplan","作戦計画","작전 계획"]
}
const sites:Record<string,Names>={
  "rune_01-01":["龙门外环 荒芜广场","龍門外環 荒蕪廣場","Barren Plaza","荒廃した広場","황폐한 광장"],
  "rune_01-02":["龙门外环 无人危楼","龍門外環 無人危樓","Abandoned High-rise","無人廃ビル","무인 폐건물"],
  "rune_01-03":["切尔诺伯格 59区废墟","切爾諾伯格 59區廢墟","Area 59 Ruins","第59区跡","제59구역 폐허"],
  "rune_02-01":["未知沙漠 荒漠","未知沙漠 荒漠","Desolate Desert","荒野の砂漠","황량한 사막"],
  "rune_02-02":["切尔诺伯格 破碎大道","切爾諾伯格 破碎大道","Broken Path","崩壊した大通り","붕괴된 거리"],
  "rune_02-03":["龙门 新街","龍門 新街","New Street","新通り","신시가지"],
  "rune_02-04":["龙门 中转站","龍門 中轉站","Transport Hub","輸送ハブ","수송 허브"],
  "rune_02-05":["龙门外环 霜冻废墟","龍門外環 霜凍廢墟","Frost-Covered Ruins","凍てつく廃墟","얼어붙은 폐허"],
  "rune_03-01":["荒野 黄铁峡谷","荒野 黃鐵峽谷","Pyrite Gorge","黄鉄の峡谷","황철 협곡"],
  "rune_03-02":["龙门 军械库东","龍門 軍械庫東","East Armory","武器庫東","무기고 동쪽"],
  "rune_04-01":["切尔诺伯格 荒废工厂","切爾諾伯格 荒廢工廠","Deserted Factory","廃工場","폐공장"],
  "rune_05-01":["荒野 风蚀高地","荒野 風蝕高地","Windswept Highland","風蝕の高原","풍식의 고지"],
  "rune_05-02":["切尔诺伯格 6区废墟","切爾諾伯格 6區廢墟","Area 6 Ruins","第6区跡","제6구역 폐허"],
  "rune_06-01":["荒野 无序矿区","荒野 無序礦區","Abandoned Mine","無秩序な鉱区","버려진 광산"],
  "rune_06-02":["哥伦比亚 闭锁监狱","哥倫比亞 閉鎖監獄","Locked-Down Prison","閉鎖監獄","폐쇄 감옥"],
  "rune_07-01":["卡西米尔 八号竞技场","卡西米爾 八號競技場","Arena 8","第8競技場","제8경기장"],
  "rune_08-01":["荒野 狂嚎沙原","荒野 狂嚎沙原","Howling Desert","狂風の砂原","울부짖는 사막"],
  "rune_08-02":["切尔诺伯格 遗弃地块","切爾諾伯格 遺棄地塊","Abandoned Plot","棄てられし区画","버려진 구역"],
  "rune_09-01":["炎国 灰齐山麓","炎國 灰齊山麓","Hui-ch'i Foothills","灰斉山麓","회제산 기슭"],
  "rune_09-02":["荒野 炽热溶洞","荒野 熾熱溶洞","Blazing Cavern","灼熱の鍾乳洞","작열하는 동굴"],
  "rune_10-01":["卡西米尔 大骑士领酒吧街","卡西米爾 大騎士領酒吧街","Grand Knight Territory Bar District","大騎士領バー通り","그랜드 나이트 영지 술집 거리"],
  "rune_10-02":["萨尔贡 沙海遗迹","薩爾貢 沙海遺跡","Sandsea Remnants","砂海の遺跡","모래바다 유적"],
  "rune_11-01":["伊比利亚 盐风溶洞","伊比利亞 鹽風溶洞","Sal Viento Karst","塩風の鍾乳洞","살 비엔토 동굴"],
  "rune_11-02":["炎国 尚蜀山道","炎國 尚蜀山道","Shangshu Trails","尚蜀山道","상촉 산길"],
  "rune_12-01":["维多利亚 伦蒂尼姆边缘区块","維多利亞 倫蒂尼姆邊緣區塊","Londinium Outskirts","ロンディニウム辺縁区画","런디니움 외곽"],
  "rune_12-02":["维多利亚 小丘郡物流站","維多利亞 小丘郡物流站","County Hillock Depot","ヒロック郡物流拠点","힐록 카운티 물류 기지"],
  "rune_13-01":["玻利瓦尔 在建沙滩","玻利瓦爾 在建沙灘","Under-Construction Beachside","建設中のビーチ","공사 중인 해변"],
  "rune_13-02":["乌萨斯 冻原矿场","烏薩斯 凍原礦場","Tundra Mines","凍原の鉱場","툰드라 광산"],
  "rune_14-01":["荒野 无名庇护所","荒野 無名庇護所","Nameless Sanctuary","名も無き庇護所","이름 없는 피난처"],
  "rune_14-02":["维多利亚 迷雾战区","維多利亞 迷霧戰區","Foggy Warzone","霧の戦場","안개 낀 전장"],
  "act38rune_01-01":["哥伦比亚 实验基地封锁区","哥倫比亞 實驗基地封鎖區","Research Base Quarantine Zone","実験基地封鎖区画","실험 기지 봉쇄 구역"],
  "act38rune_01-02":["玻利瓦尔 翻修中沙滩","玻利瓦爾 翻修中沙灘","Beach Repair","改修中のビーチ","보수 중인 해변"],
  "act38rune_01-03":["维多利亚 淤浊沼泽","維多利亞 淤濁沼澤","Muddy Bog","濁った沼地","탁한 늪지"],
  "act38rune_01-04":["切尔诺伯格 13区废墟","切爾諾伯格 13區廢墟","Area 13 Ruins","第13区跡","제13구역 폐허"],
  "crisis_v2_01-01":["维多利亚 灰烬泽地","維多利亞 灰燼澤地","Ashen Swampland","灰燼の沼地","잿빛 늪지"],
  "crisis_v2_01-02":["大炎 设防关隘","大炎 設防關隘","Fortified Pass","防衛関所","방어 관문"],
  "crisis_v2_01-03":["哥伦比亚 联邦监狱","哥倫比亞 聯邦監獄","Federal Prison","連邦監獄","연방 교도소"],
  "crisis_v2_02-01":["伊比利亚 不朽厅堂","伊比利亞 不朽廳堂","Immortal Hall","不朽の広間","불멸의 전당"],
  "crisis_v2_02-02":["莱塔尼亚 月落环巷","萊塔尼亞 月落環巷","Moonfall Alley","月落の路地","달이 지는 골목"],
  "crisis_v2_02-03":["维多利亚 枯苇泥淖","維多利亞 枯葦泥淖","Dryreed Morass","枯葦の泥沼","마른 갈대 늪지"],
  "crisis_v2_03-01":["维多利亚 浸血焦土","維多利亞 浸血焦土","Blood-Soaked Earth","血染めの焦土","피로 물든 초토"],
  "crisis_v2_03-02":["莱塔尼亚 落尘狭路","萊塔尼亞 落塵狹路","Path of Dust","塵降る小道","먼지 쌓인 길"],
  "crisis_v2_03-03":["谢拉格 蚀裂冰湖","謝拉格 蝕裂冰湖","Fissure Glacier","亀裂の氷湖","균열 빙하"],
  "crisis_v2_04-01":["哥伦比亚 滞空焦点","哥倫比亞 滯空焦點","Hovering Focal Point","滞空焦点","공중 초점"],
  "crisis_v2_04-03":["卡兹戴尔 熔炉检修口","卡茲戴爾 熔爐檢修口","Furnace Inspection Gate","溶鉱炉点検口","용광로 점검구"],
  "crisis_v2_04-05":["维多利亚 巫诅骸地","維多利亞 巫詛骸地","Bewitched Boneyard","呪われた墓地","저주받은 묘지"],
  "crisis_v2_05-01":["大炎 墨染书阁","大炎 墨染書閣","Ink Stained Library","墨染めの書閣","먹으로 물든 서고"],
  "crisis_v2_05-03":["哥伦比亚 阴郁影棚","哥倫比亞 陰鬱影棚","Gloomy Studio","陰鬱なスタジオ","음울한 스튜디오"],
  "crisis_v2_05-05":["乌萨斯 血刺坑道","烏薩斯 血刺坑道","Bloodthorn Mine","血棘の坑道","혈극 갱도"]
}

export function contractSite(code:string,zone:string,locale:string){
  const index=["zh-CN","zh-TW","en","ja","ko"].indexOf(locale)
  const key=code.replace(/^crisis_v2_01-0([4-7])$/,(_,n)=>"act38rune_01-0"+(Number(n)-3))
  const site=sites[key]
  if(site)return {name:site[index],area:groups[zone]?.[index]}
}
