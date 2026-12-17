interface LogRecord {
  raw:string
  time:string
  pid:number
  level:string
  message:string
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
