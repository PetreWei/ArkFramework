#include <string_view>
namespace ark::web {
std::string_view page() {
return R"web(<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="data:,"><title>本地资源 · ArkFramework</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#101519;color:#e5edf1;font:15px/1.6 system-ui,"Microsoft YaHei",sans-serif}
main{max-width:1120px;margin:auto;padding:20px 4vw}header,nav,footer,.row{display:flex;align-items:center;gap:12px}
header{padding-bottom:18px;border-bottom:1px solid #344047}strong{letter-spacing:1px}em{color:#63dace;font-style:normal}
small,span,footer{color:#9eb0bb}header span{margin-left:auto}h1{margin:16px 0 12px;font-size:28px}
button,input{background:#202a31;border:1px solid #344047;border-radius:5px;color:inherit;font:inherit;padding:7px 15px}
button{cursor:pointer}button:hover,button[aria-pressed=true]{background:#173637;border-color:#55cbbd;color:#93f6e6}
button:disabled{opacity:.4;cursor:default}input{flex:1;min-width:100px}nav{flex-wrap:wrap;margin-bottom:18px}
section{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.24fr);gap:22px}
article{background:#182026;border:1px solid #303b42;border-radius:8px;padding:20px;align-self:start;position:sticky;top:15px}
.row{border:0;border-bottom:1px solid #2a353c;border-radius:0;background:transparent;width:100%;text-align:left;padding:9px 10px}
.row b{font:600 14px monospace;color:#69ddcb;min-width:85px}.row span{margin-left:auto;font-size:12px}
footer{margin-top:18px;justify-content:space-between}h2{margin:4px 0 0}img{width:100px;display:block;margin:18px 0}
.map{display:grid;gap:2px;margin:15px 0 6px;max-width:410px}
.enemy{display:grid;grid-template-columns:1fr 55px 100px;padding:5px 0;border-bottom:1px solid #293339;font-variant-numeric:tabular-nums}
.enemy span{text-align:right}.enemy b{font-weight:500;font-size:14px}
.row div{overflow-wrap:anywhere}.row span{white-space:nowrap}
@media(min-width:731px) and (max-height:850px){.map{max-width:330px}article{padding:15px}h2{font-size:20px;display:inline;margin:0 12px}}
.map i{aspect-ratio:1;background:#36444c;border-radius:2px}
.map .tile_start{background:#ee806b}.map .tile_end{background:#6dbaf9}.map .tile_wall{background:#778993}
.map .tile_hole{background:#090d10}p{margin:12px 0}article p+div{max-height:32vh;overflow:auto}
@media(max-width:730px){section{display:flex;flex-direction:column-reverse}article{position:static;width:100%}header{flex-wrap:wrap}nav input{flex-basis:100%}}
</style>
<main><header><strong><em>ARK</em>FRAMEWORK</strong><small>6.8 · 本地预览</small><span id="state">正在连接</span><button id="stop">关闭服务</button></header>
<h1>资源目录</h1>
<nav><button id="stages" aria-pressed="true">关卡</button><button id="operators" aria-pressed="false">干员</button>
<input type="search" id="q" placeholder="搜索名称、编号或 ID" aria-label="搜索资源"></nav>
<section><div><div id="rows"></div><footer><button id="prev">上一页</button><span id="count"></span><button id="next">下一页</button></footer></div>
<article id="detail">选择左侧条目查看详情</article></section></main>
<script nonce="arkpreview">
const el=id=>document.getElementById(id), token=location.hash.slice(1)||sessionStorage.getItem('session');
history.replaceState(null,'','/');
if(token)sessionStorage.setItem('session',token);
let mode='stages',page=0,active='',url='',closed=false,details=false;
const data={},size=12,auth={Authorization:'Bearer '+token};
async function api(path,method='GET'){
 const r=await fetch('/api/v1/'+path,{headers:auth,method});
 if(!r.ok)throw Error(String(r.status));return r
}
function node(type,text){const n=document.createElement(type);n.textContent=text;return n}
async function show(e){
 const box=el('detail'),id=active=e.id;
 if(url){URL.revokeObjectURL(url);url=''}
 box.replaceChildren(node('em',e.code),node('h2',e.name),node('small',e.id+'  ·  '+category(e)));
 try{
  if(mode==='operators'){
   const img=await (await api('avatars/'+encodeURIComponent(id))).blob();
   if(active!==id)return;
   const pic=document.createElement('img');pic.alt=e.name;pic.src=url=URL.createObjectURL(img);box.append(pic);return
  }
  if(!details){box.append(node('p','当前版本提供关卡基础信息。'));return}
  const d=await (await api('stages/'+encodeURIComponent(id))).json();
  if(active!==id)return;
  const grid=document.createElement('div');grid.className='map';
  grid.style.gridTemplateColumns='repeat('+d.cells[0].length+',1fr)';
  for(const row of d.cells)for(const cell of row){const tile=document.createElement('i');tile.className=cell.key;tile.title=cell.key;grid.append(tile)}
  box.append(grid,node('small','红色入口 · 蓝色目标点'),node('p',d.waves+' 波  /  主波次声明 '+d.total+'  /  分支声明 '+d.branchCount));
  const enemies=document.createElement('div');
  for(const e of d.enemies){
   const line=document.createElement('div');line.className='enemy';
   line.append(node('b',e.name),node('span','× '+e.count),node('span','HP '+e.hp));
   line.title='攻击 '+e.attack+' · 防御 '+e.defense+' · 法抗 '+e.resist+' · 分支 '+e.branchCount;
   enemies.append(line)
  }
  box.append(enemies)
 }catch{if(active===id)box.append(node('p','暂无本地详情'))}
}
function category(e){
 const labels={MAIN:'主线',ACTIVITY:'活动',DAILY:'资源',CAMPAIGN:'剿灭',WARRIOR:'近卫',PIONEER:'先锋',SNIPER:'狙击',MEDIC:'医疗',TANK:'重装',SUPPORT:'辅助',CASTER:'术师',SPECIAL:'特种'};
 const kind=labels[e.category]||e.category;
 const variant=e.id.endsWith('#f#')?'突袭':e.id.endsWith('#s#')?'六星':e.id.startsWith('tough_')?'磨难':'';
 return variant?kind+' · '+variant:kind
}
function render(){
 const q=el('q').value.trim().toLowerCase(),all=data[mode]||[];
 const found=q?all.filter(e=>[e.name,e.code,e.id].some(x=>x.toLowerCase().includes(q))):all;
 if(q)found.sort((a,b)=>Number(b.code.toLowerCase()===q)-Number(a.code.toLowerCase()===q));
 const start=page*size,rows=el('rows');rows.replaceChildren();
 el('count').textContent=found.length?(start+1)+'–'+Math.min(start+size,found.length)+' / '+found.length:'无匹配结果';
 el('prev').disabled=page===0;el('next').disabled=start+size>=found.length;
 for(const e of found.slice(start,start+size)){
  const b=node('button','');b.className='row';b.append(node('b',e.code),node('div',e.name),node('span',category(e)));
  b.onclick=()=>{for(const r of rows.children)r.setAttribute('aria-pressed',r===b);show(e)};rows.append(b)
 }
 if(rows.firstChild)rows.firstChild.click();else{active='';el('detail').textContent='无可显示的条目'}
}
for(const k of ['stages','operators'])el(k).onclick=()=>{
 mode=k;page=0;el('q').value='';for(const m of ['stages','operators'])el(m).setAttribute('aria-pressed',m===mode);render()
};
el('prev').onclick=()=>{page--;render()};el('next').onclick=()=>{page++;render()};
el('q').oninput=()=>{page=0;render()};
el('stop').onclick=async()=>{closed=true;try{await api('stop','POST')}finally{sessionStorage.removeItem('session');el('state').textContent='连接已关闭';el('stop').disabled=true}};
async function init(){
 try{
  const s=await (await api('status')).json();details=s.details;
  el('state').textContent=s.loaded?'本机在线 · 只读':'未找到 resource-index.tsv';
  for(const k of ['stages','operators']){data[k]=await (await api(k)).json();el(k).textContent+='  '+data[k].length}
  render();
  let events;
  for(let i=0;i<6;i++){
   events=await fetch('/api/v1/events',{headers:auth});
   if(events.status!==429)break;
   await new Promise(resolve=>setTimeout(resolve,450))
  }
  if(!events.ok)throw Error('events');
  const reader=events.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending='';
  for(;;){
   const part=await reader.read();if(part.done)break;
   const frames=(pending+part.value).split('\n\n');pending=frames.pop();
   if(frames.some(f=>f.startsWith('event: index-changed')))
    el('state').textContent='目录已更新，重启服务后生效';
  }
 }catch{}
 if(!closed)el('state').textContent='连接已断开，请重新打开工作台';
}
init();
</script></html>)web";
}
}
