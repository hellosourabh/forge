import {stripVTControlCharacters} from 'node:util'

// Only style agent prose. Never interpret terminal escapes from model output.
export function markdown(value,styled=false){
  const text=stripVTControlCharacters(String(value)).replace(/\r\n/g,'\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g,'')
  const paint=(code,s)=>styled?'\x1b['+code+'m'+s+'\x1b[0m':s
  let fence=''
  const rows=[]
  for(const line of text.split('\n')){
    const block=line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
    if(fence){
      if(block&&block[1].startsWith(fence)&&!block[2].trim())fence=''
      else rows.push(paint(36,line))
      continue
    }
    if(block){fence=block[1];continue}
    const heading=/^#{1,6}\s+/.test(line)
    const parts=[]
    const inline=line.replace(/^#{1,6}\s+/,'').replace(/^(\s*)[-*+]\s+/,'$1• ')
      .replace(/(`+)(.+?)\1/g,(_,ticks,body)=>{
        parts.push(body)
        return '\x00'+(parts.length-1)+'\x00'
      })
      .replace(/\*\*(?=\S)(.+?)(?<!\s)\*\*/g,(_,s)=>paint(1,s))
      .replace(/(?<!\w)__(?=\S)(.+?)(?<!\s)__(?!\w)/g,(_,s)=>paint(1,s))
      .replace(/\x00(\d+)\x00/g,(_,n)=>paint(36,parts[n]))
    rows.push(heading?paint('1;36',inline):inline)
  }
  return rows.join('\n')
}
