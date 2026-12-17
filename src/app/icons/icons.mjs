import {readFileSync} from "node:fs"
export const dir=new URL(".",import.meta.url)
const mark=readFileSync(new URL("mark.svg",dir),"utf8")
const circle=color=>`<circle cx="32" cy="32" r="8" fill="${color}" stroke="#101923" stroke-width="2"/>`
const badges={
  app:"",
  offline:circle("#a6b5c6")+'<circle cx="32" cy="32" r="4" fill="#101923"/>',
  waiting:circle("#54bcff")+'<path d="M32 27v5l4 2" stroke="#071829" stroke-width="2.6" fill="none"/>',
  busy:circle("#54bcff")+'<path d="M27 32h10" stroke="#071829" stroke-width="3"/>',
  connected:circle("#45ed87"),
  attention:'<path d="M31 20 42 31 31 42 20 31Z" fill="#ffbb42" stroke="#101923" stroke-width="3"/>',
  error:circle("#ff606c")+'<path d="M28 28l8 8m0-8-8 8" stroke="#240916" stroke-width="3"/>'
}

export const icons=Object.fromEntries(Object.entries(badges).map(([name,badge])=>
  [name,mark.replace("</svg>",badge+"</svg>")]))
