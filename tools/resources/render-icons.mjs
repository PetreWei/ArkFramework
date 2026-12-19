// Optional asset refresh only. Normal builds use the checked-in Windows resources.
import {chromium} from "playwright"
import {writeFileSync} from "node:fs"
import {dir,icons} from "../../src/app/icons/icons.mjs"
// ICO directory entries point directly to PNG frames.
function pack(frames){
  const header=Buffer.alloc(6+frames.length*16)
  header.writeUInt16LE(1,2)
  header.writeUInt16LE(frames.length,4)
  let offset=header.length
  frames.forEach(({size,png},i)=>{
    const pos=6+i*16
    header[pos]=header[pos+1]=size%256
    header.writeUInt16LE(1,pos+4)
    header.writeUInt16LE(32,pos+6)
    header.writeUInt32LE(png.length,pos+8)
    header.writeUInt32LE(offset,pos+12)
    offset+=png.length
  })
  return Buffer.concat([header,...frames.map(f=>f.png)])
}
const browser=await chromium.launch({executablePath:process.env.ARK_CHROMIUM})
try{
  const page=await browser.newPage()
  for(const [name,svg] of Object.entries(icons)){
    const sizes=[16,20,24,28,32,40,48,64,...(name!=="app"?[]:[96,128,256])]
    const frames=[]
    for(const size of sizes){
      const data=await page.evaluate(async({svg,size})=>{
        const image=new Image()
        image.src="data:image/svg+xml,"+encodeURIComponent(svg)
        await image.decode()
        const canvas=document.createElement("canvas")
        canvas.width=canvas.height=size
        canvas.getContext("2d").drawImage(image,0,0,size,size)
        return canvas.toDataURL().split(",")[1]
      },{svg,size})
      frames.push({size,png:Buffer.from(data,"base64")})
    }
    writeFileSync(new URL(name+".ico",dir),pack(frames))
  }
}finally{await browser.close()}
