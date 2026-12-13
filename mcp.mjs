import {createInterface} from 'node:readline'
import {readFileSync, appendFileSync} from 'node:fs'
import {join} from 'node:path'

const tool = {
  name:'evidence',
  annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
  description:'Read original evidence by ID from the manifest. Omit ID to list. Optional inclusive line range. Read all parts of each diff before approval.',
  inputSchema:{type:'object',properties:{id:{type:'integer',minimum:0},start:{type:'integer',minimum:1},end:{type:'integer',minimum:1}},additionalProperties:false}
}

export function serve(dir) {
  const manifest=JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8'))
  function read({id,start=1,end}={}) {
    if(id===undefined) return JSON.stringify(manifest)
    const entry=manifest[id]
    if(!Number.isSafeInteger(id)||id<0||!entry||!Number.isSafeInteger(start)||start<1||
      (end!==undefined&&(!Number.isSafeInteger(end)||end<start))||start>entry.lines) throw Error('Invalid evidence ID or range')
    const last=Math.min(end??entry.lines,entry.lines)
    const data=readFileSync(join(dir,id+'.txt'),'utf8').split('\n').slice(start-1,last).join('\n')
    appendFileSync(join(dir,'reads.jsonl'),JSON.stringify([id,start,last])+'\n')
    return JSON.stringify({id,start,end:last,total:entry.lines,data})
  }
  const send=body=>console.log(JSON.stringify({jsonrpc:'2.0',...body}))
  createInterface({input:process.stdin,crlfDelay:Infinity}).on('line',line=>{
    let msg
    try {msg=JSON.parse(line)} catch {return send({id:null,error:{code:-32700,message:'Parse error'}})}
    if(msg?.jsonrpc!=='2.0'||typeof msg.method!=='string') return send({id:null,error:{code:-32600,message:'Invalid request'}})
    const {id,method,params}=msg
    if(id===undefined)return
    let result
    if(method==='initialize'){
      const versions=['2025-11-25','2025-06-18','2025-03-26','2024-11-05']
      result={protocolVersion:versions.includes(params?.protocolVersion)?params.protocolVersion:versions[0],
        capabilities:{tools:{}},serverInfo:{name:'forge-evidence',version:'0.3.0'}}
    } else if(method==='ping') result={}
    else if(method==='tools/list') result={tools:[tool]}
    else if(method==='tools/call'&&params?.name==='evidence'){
      try {result={content:[{type:'text',text:read(params.arguments)}]}}
      catch(e){result={isError:true,content:[{type:'text',text:e.message}]}}
    } else return send({id,error:{code:-32601,message:'Unknown method or tool'}})
    send({id,result})
  })
}

export function uncovered(dir,manifest) {
  let reads=[]
  try {reads=readFileSync(join(dir,'reads.jsonl'),'utf8').trim().split('\n').map(s=>JSON.parse(s))} catch {}
  return manifest.filter(({id,lines,kind})=>{
    if(kind!=='diff')return false
    let seen=0
    for(const [,start,end] of reads.filter(r=>r[0]===id).sort((a,b)=>a[1]-b[1])){
      if(start>seen+1)break
      seen=Math.max(seen,end)
    }
    return seen<lines
  })
}
