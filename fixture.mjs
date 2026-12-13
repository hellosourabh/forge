import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const args=process.argv.slice(2),mode=process.env.SCENARIO
if(args[0]==='exec'){
  const prompt=readFileSync(0,'utf8')
  if(!args.includes('-o')){
    assert(prompt.includes('Review only.'))
    console.log('Missing an assertion for the new file.')
    process.exit(0)
  }
  const out=args[args.indexOf('-o')+1]
  let decision='build'
  const tasks=prompt.includes('independent tasks')?['first file','second file']:undefined
  if(mode==='recall'&&out.endsWith('plan.json'))assert(prompt.includes('Keep feature files separate'))
  if(mode==='full'){
    assert(args.includes('--dangerously-bypass-approvals-and-sandbox'))
    assert(!args.includes('read-only'))
  }else assert(args.includes('read-only'))
  if(out.includes('review-')){
    assert(!prompt.includes('private-test-log'))
    const params=JSON.parse(args.find(a=>a.startsWith('mcp_servers.forge.args=')).split('=').slice(1).join('='))
    const requests=[['initialize',{protocolVersion:'2025-06-18'}],['tools/list'],['tools/call',{name:'evidence',arguments:{}}],['tools/call',{name:'evidence',arguments:{id:-1}}]]
    const call=()=>execFileSync(process.execPath,params,{input:requests.map(([method,params],id)=>JSON.stringify({jsonrpc:'2.0',method,params,id})).join('\n')+'\n',encoding:'utf8'}).trim().split('\n').map(s=>JSON.parse(s).result)
    const [init,list,manifest,error]=call()
    assert.equal(init.protocolVersion,'2025-06-18')
    assert.equal(list.tools[0].name,'evidence')
    assert(error.isError)
    const diffs=JSON.parse(manifest.content[0].text).filter(m=>m.kind==='diff')
    assert(diffs.some(m=>m.name==='new file.txt'))
    for(const {id,lines} of diffs){
      requests.push(['tools/call',{name:'evidence',arguments:{id,start:1,end:2}}])
      if(mode!=='skip')requests.push(['tools/call',{name:'evidence',arguments:{id,start:3,end:lines}}])
    }
    assert(call().slice(4).every(r=>!r.isError))
    if(mode==='tamper')writeFileSync('changed.txt','unsafe')
    decision=mode==='cycle'&&out.includes('review-0')?'revise':'approve'
  }
  writeFileSync(out,JSON.stringify({decision,details:'fixture decision',tasks,memory:'Keep feature files separate'}))
  console.log(JSON.stringify({type:'turn.completed',usage:{input_tokens:120,cached_input_tokens:20,output_tokens:5}}))
}else if(args[0]==='-p'){
  const p=args.at(-1)
  if(mode==='full'){
    for(const flag of ['--force','--trust','--approve-mcps'])assert(args.includes(flag))
    assert.equal(args[args.indexOf('--sandbox')+1],'disabled')
  }else assert(!args.includes('--force'))
  if(p.includes('You are the conversational part of Forge')){
    if(args.includes('plan')){
      assert(p.includes('implementation plan'))
      console.log(JSON.stringify({result:'Create new file.txt with tests.',session_id:'local-chat'}))
      process.exit(0)
    }
    assert(args.includes('ask'))
    assert(args.includes('--trust'))
    const result=p.includes('Add a new file')?'Checking the repo.FORGE_BUILD\nCreate new file.txt':args.includes('--resume')?'resumed reply':'**first reply**'
    console.log(JSON.stringify({result,session_id:'local-chat'}))
    process.exit(0)
  }
  if(p.includes('Implement only your assignment')){
    const first=p.includes('"assignment":"first file"')
    writeFileSync(first?'../one.started':'../two.started','ok')
    for(let i=0;i<100&&!existsSync(first?'../two.started':'../one.started');i++)
      await new Promise(resolve=>setTimeout(resolve,30))
    assert(existsSync('../one.started')&&existsSync('../two.started'))
    if(mode==='workerfail'&&!first)process.exit(2)
    writeFileSync(first||mode==='overlap'?'new file.txt':'second.txt',first?'first':'second')
  }else if(!args.includes('ask')){
    const repair=p.includes('Repair test failure')
    writeFileSync('new file.txt',mode==='fail'||(mode==='escalate'&&!p.includes('"advice":"fixture decision"'))||(mode==='cycle'&&!repair&&!p.includes('"findings":"fixture decision"'))?'bad':repair?'fixed':'complete')
  }
  console.log(JSON.stringify({result:'fixture discovery'}))
}else{
  console.log('private-test-log')
  if(readFileSync('new file.txt','utf8')==='bad')process.exitCode=1
}
