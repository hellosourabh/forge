import {markdown} from './markdown.mjs'
import {emitKeypressEvents} from 'node:readline'
import {runs} from './project.mjs'

const tabs=['Overview','Workers','History','Memory']
const clean=v=>String(v).replace(/[\x00-\x1f\x7f-\x9f]/g,' ')
const duration=(a,b)=>Math.max(0,Math.floor(((b||Date.now())-a)/1000))+'s'
export function render(items,index=0,tab=0,width=100,height=35,offset=0,color=false){
  if(!items.length)return 'FORGE    No runs yet. Start forge run in this repository.    Q quit'
  const s=items[index]
  const head=['FORGE   /   '+tabs[tab].toUpperCase()+'     '+(index+1)+' of '+items.length+'     '+s.id.slice(0,8)+'     '+duration(s.started,s.finished),
    s.stage+'    '+s.goal,'─'.repeat(width-1)]
  const sum=k=>s.usage.reduce((n,u)=>n+(u[k]||0),0)
  const workers=(s.workers||[]).map(w=>'  '+w.id+'   '+w.status.padEnd(11)+' '+duration(w.started,w.finished).padEnd(7)+' '+markdown(w.task))
  const body=tab===1?workers.concat(s.workers?.flatMap(w=>w.error?[w.error]:w.files?.map(f=>w.id+'   '+f)??[])??[]):
    tab===2?s.history.map((h,i)=>(i+1)+'   '+h):
    tab===3?['Recalled decisions',...(s.recalled||[]).map(m=>markdown(m.note)),'Review note',markdown(s.memory||'None yet')]:
    ['CODEX    '+sum('input_tokens')+' input    '+sum('cached_input_tokens')+' cached    '+sum('output_tokens')+' output',
     'CURSOR   '+workers.length+' build workers    '+(s.recalled?.length||0)+' decisions recalled',...workers,
     'CHECKS   '+(s.checks?.map(c=>c.label+' '+c.status).join('   ')||'Waiting'),
     'RECENT   '+s.history.slice(-4).join('  >  '),s.error||markdown(s.review||s.plan||''),'Worktree   '+s.cwd]
  const wrap=body.flatMap(row=>clean(row).match(new RegExp('.{1,'+(width-1)+'}','gu'))||[''])
  const n=Math.max(1,height-6)
  const start=Math.min(Math.max(0,wrap.length-n),offset)
  const lines=[...head,...wrap.slice(start,start+n),'─'.repeat(width-1),'←/→ runs   Tab view   ↑/↓ scroll   Q quit   •   refresh 1s']
  return lines.map((l,i)=>{
    const v=clean(l).slice(0,width-1)
    return color&&(i===0||i===1)?'\x1b[1;'+(i===0?36:s.error?31:32)+'m'+v+'\x1b[0m':v
  }).join('\n')
}

export function dashboard(repo,once,{stdin,stdout}=process){
  if(once||!stdin.isTTY||!stdout.isTTY)return console.log(render(runs(repo),0,0,110,1000))
  let index=0,tab=0,offset=0,pinned
  function draw(){
    const items=runs(repo)
    index=pinned?Math.max(0,items.findIndex(s=>s.id===pinned)):0
    stdout.write('\x1b[H\x1b[2J'+render(items,index,tab,Math.max(20,stdout.columns||80),stdout.rows||24,offset,true))
  }
  function restore(){
    clearInterval(timer)
    stdin.off('keypress',key)
    stdin.setRawMode(false)
    stdin.pause()
    stdout.write('\x1b[?25h\x1b[?1049l')
  }
  function key(_,k){
    if(['q','escape'].includes(k.name)||k.ctrl&&k.name==='c'){
      process.off('exit',restore)
      return restore()
    }
    if(['left','right'].includes(k.name)){
      const items=runs(repo)
      const next=Math.min(items.length-1,index+(k.name==='right'?1:-1))
      pinned=next>0?items[next].id:null
      offset=0
    }
    if(k.name==='tab'){tab=(tab+1)%tabs.length;offset=0}
    if(k.name==='down')offset++
    if(k.name==='up')offset=Math.max(0,offset-1)
    draw()
  }
  emitKeypressEvents(stdin)
  stdin.setRawMode(true)
  stdin.on('keypress',key)
  stdout.write('\x1b[?1049h\x1b[?25l')
  const timer=setInterval(draw,1000)
  process.once('exit',restore)
  draw()
}
