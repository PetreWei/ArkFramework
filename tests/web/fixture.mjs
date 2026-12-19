import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {mkdtempSync,rmSync} from "node:fs"
import {join} from "node:path"
import {tmpdir} from "node:os"
import {createInterface} from "node:readline"

export async function isolated(test) {
  const root=mkdtempSync(join(process.argv[3] || tmpdir(),"ark-test-"))
  const children=[]
  function launch(mode,dir=root,exe=process.argv[2],accept=false){
    const env={...process.env}
    delete env.ARK_TEST_ACCEPT_UPDATE
    if(accept) env.ARK_TEST_ACCEPT_UPDATE="1"
    const child=spawn(exe,[dir,mode],{env,windowsHide:true,stdio:["pipe","pipe","inherit"]})
    child.lines=createInterface({input:child.stdout})[Symbol.asyncIterator]()
    child.line=async()=> (await child.lines.next()).value
    child.done=new Promise((resolve,reject)=>{
      child.once("error",reject)
      child.once("close",resolve)
    })
    child.ok=async()=>assert.equal(await child.done,0,mode)
    children.push(child)
    return child
  }
  try {await test(root,launch)}
  finally {
    for(const c of children) if(c.exitCode===null)c.kill()
    await Promise.allSettled(children.map(c=>c.done))
    rmSync(root,{recursive:true,force:true,maxRetries:6})
  }
}

export async function client(host){
  const url=new URL(await host.line())
  assert(url.hostname==="127.0.0.1" && url.hash.length===65)
  assert(Number(url.port)>=49152 && Number(url.port)<=65535,"Host must use a browser-compatible dynamic port")
  const auth={Authorization:"Bearer "+url.hash.slice(1)}
  async function request(path,data,status=200,headers={}){
    const body=typeof data==="string"?data:JSON.stringify(data)
    const requestHeaders=new Headers({...auth,Origin:url.origin,"Content-Type":typeof data==="string"?"text/plain":"application/json",...headers})
    for(const [key,value] of Object.entries(headers))if(value===undefined)requestHeaders.delete(key)
    const res=await fetch(url.origin+"/api/v1/"+path,{
      method:data===undefined?"GET":"POST",body,signal:AbortSignal.timeout(8000),
      headers:requestHeaders
    })
    assert(res.status===status || (status===200 && res.status===204),path+" returned "+res.status)
    return res
  }
  async function call(...args){
    const response=await request(...args)
    const text=await response.text()
    if(response.ok && text)return JSON.parse(text)
  }
  return {url,auth,call,request,system:()=>call("system"),stop:async()=>{
    await call("stop",{},204)
    await host.ok()
  }}
}
