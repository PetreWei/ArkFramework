import type {Intel} from "../intelligence/intel"
export interface DuelSide { pool:string; min:number; max:number }
export interface DuelRules {
  rounds:{round:number; score:number; Left:DuelSide; Right:DuelSide}[]
  pools:Record<string,Record<string,number>>
}
export interface Stage {
  duel?: DuelRules | null
  familyKey?: string
  kind?: "operation"|"layout"|"asset"
  levelKey?: string
  order?: number
  id: string
  code: string
  name: string
  category: string
  memberships?: {id:string;title:string;order:number}[]
  zone?: string
  area?: string
  variant?: string
  presetRoster?: string[]
  preview?: "level" | "map" | "record"
  operator?: string
  names?: Record<string,string>
  areas?: Record<string,string>
  trainingCamp?: boolean
  preset?: boolean
  path: string
  difficulty: string
}
export const operationKey=(s:Stage)=>s.familyKey ?? s.id

export function capability(s:Stage, live?:{presetFormations?:boolean;trainingGrounds?:string[]}|null){
  if(s.preview==="record" || s.category==="DUEL")return "unsupported"
  if(s.preview || s.kind==="asset")return "preview"
  if(s.trainingCamp)return live?.trainingGrounds?.includes(s.id) ? "preset" : "preview"
  if(s.presetRoster && live?.presetFormations)return "preset"
  return s.preset ? "unsupported" : "custom"
}

export function latestOperation(stages:Stage[]) {
  let last:Stage|undefined
  for(const s of stages) {
    if(!last || (s.order??0)>(last.order??0)) last=s
  }
  if(!last)return
  const key=operationKey(last)
  return stages.find(s=>operationKey(s)===key && !/(#f#|#s#?|_ex)$|^tough_|bossrush_(tm|ex|fin)/.test(s.id)) ?? last
}

export interface StageView {
  selection: number
  english: boolean
  catalog: Stage[]
  categories: Record<string,string>
  current: Stage
  adjacent: (Stage|undefined)[]
  starred: Set<string>
  squad: boolean
  details: null | false | Intel
  select: (id: string) => void
  history?: ()=>void
  mark: (id: string) => void
  panel: (squad: boolean) => void
}

const order = new Intl.Collator("en", {numeric:true})
export const fixedSquad=(stage:Stage)=>!!(stage.preset || stage.trainingCamp || stage.presetRoster)
export function searchStages(stages:Stage[], keywords:string) {
  const query = keywords.trim().toLowerCase()
  const tokens = query.split(/[\s/／]+/).filter(Boolean)
  const normal = (s:Stage)=>(!s.preview || !s.variant || s.variant==="NORMAL") && !["突袭","磨难","六星","Challenge","Six-star","Adverse"].includes(s.variant||s.difficulty)
  const rank = (s:Stage) => {
    if (!query) return 0
    const code = s.code.toLowerCase()
    if (code === query || s.id.toLowerCase() === query) return 0
    return code.startsWith(query) ? 1 : 2
  }
  return stages.filter(s =>
    tokens.every(word => [s.code,s.name,s.id,s.path,s.difficulty].some(x => x?.toLowerCase().includes(word)))
  ).sort((a,b) => rank(a) - rank(b) || (a.order??Infinity)-(b.order??Infinity) || order.compare(a.code,b.code) ||
    Number(normal(b)) - Number(normal(a)))
}
