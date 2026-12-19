import type {Settings,Snapshot} from "../app/main"

interface LogRecord {
  raw:string
  time:string
  pid:number
  level:string
  message:string
}

// Shorten successful runtime messages only. Never rewrite the underlying log.
export function displayMessage(row:LogRecord){
  if(row.level!=="1")return row.message
  const match=/^(Loaded .+? from |.+? CSV exported: )[a-z]:[\\/].*?[\\/]runtime[\\/](cache|exports)[\\/]([^\\/\r\n]+)$/i.exec(row.message)
  return match?match[1]+match[2]+"/"+match[3]:row.message
}

// Match the native prefix only. Keep stack traces and old unstructured logs intact.
const levels:Record<string,string>={DEBUG:"0",INFO:"1",WARN:"2",ERROR:"3"}
const prefix=/^\[(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3})\]\[PID (\d+)\]\[(\d+|DEBUG|INFO|WARN|ERROR)\] ?(.*)$/
export function parseLog(text:string):LogRecord[] {
  const rows:LogRecord[]=[]
  for(const line of text.split(/\r?\n/)){
    const match=prefix.exec(line)
    if(match){
      const [,time,pid,token,message]=match
      const level=levels[token] ?? token
      rows.push({raw:line,time,pid:Number(pid),level,message})
    }else if(line){
      const previous=rows[rows.length-1]
      if(previous?.time && /^\s/.test(line)){
        previous.message+="\n"+line
        previous.raw+="\r\n"+line
      }else rows.push({raw:line,time:"",pid:0,level:"",message:line})
    }
  }
  return rows
}

export function windowsCode(code:number){
  const value=code >>> 0
  return value ? value+" (0x"+value.toString(16).toUpperCase().padStart(8,"0")+")" : ""
}

export function lastFailure(data?:Settings){
  if(!data || data.native)return null
  return data.lastFailure ?? (data.launchFailed ? {code:data.launchError, observedAtMs:0} : null)
}

// Allowlist fields. Never serialize raw status, log lines, paths or game content.
export function diagnosticSummary(data:Settings,state:Snapshot,session:string){
  const status=state.suspended?"minimized":state.connected?"connected":session
  const failure=state.connected ? null : lastFailure(data)
  const owner=data.managed?"workbench":data.phase?"external":"none"
  const plugins=["unknown","active","unloaded","failed","pending"]
  return [
    "ArkFramework diagnostics · "+new Date().toISOString(),
    "Build = "+data.build,
    "Workbench PID = "+data.pid,
    "Tray = "+(data.tray?"active":"unavailable"),
    "Connection = "+status,
    "Session = "+session,
    "Owner = "+owner,
    "Core PID = "+(data.native||"none"),
    "Last Windows error = "+(failure ? windowsCode(failure.code)||"unspecified" : "none"),
    ...(failure?.observedAtMs ? ["Error observed (UTC) = "+new Date(failure.observedAtMs).toISOString()] : []),
    "Missing runtime files = "+data.missingFiles.length,
    ...data.plugins.map(p=>"Plugin "+p.id+" = "+(p.state ? plugins[p.state]||"unknown" : p.installed?"installed":"missing"))
  ].join("\r\n")+"\r\n"
}
