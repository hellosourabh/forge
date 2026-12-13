import {dashboard} from './dashboard.mjs'
import {runsRoot} from './project.mjs'
import {PassThrough} from 'node:stream'
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync,spawnSync} from 'node:child_process'
const fixture=join(import.meta.dirname,'fixture.mjs')
for(const [mode,expected] of Object.entries({parallel:'approved-pending-human',workerfail:'Cursor failed',overlap:'Worker overlap',cycle:'approved-pending-human',escalate:'approved-pending-human',skip:'Incomplete diff',fail:'Checks still failing',tamper:'Changes during review',dirty:'clean committed'})){
  test(mode,t=>{
    const temp=mkdtempSync(join(tmpdir(),'forge smoke '))
    t.after(()=>rmSync(temp,{recursive:true,force:true,maxRetries:3}))
    const cwd=join(temp,'repo')
    mkdirSync(cwd)
    const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8'})
    git('init','-q')
    writeFileSync(join(cwd,'original'),'unchanged')
    git('add','.')
    git('-c','user.name=Fixture','-c','user.email=test@example.test','commit','-qm','initial')
    if(mode==='dirty')writeFileSync(join(cwd,'original'),'pending')
    const multi=['parallel','overlap','workerfail'].includes(mode)
    const r=spawnSync(process.execPath,[join(import.meta.dirname,'forge.mjs'),'run','implement "feature" & keep paths',...(multi?['--workers','2']:[]),'--',process.execPath,fixture],{cwd,encoding:'utf8',env:{...process.env,FORGE_HOME:join(temp,'settings'),FORGE_CODEX:fixture,FORGE_CURSOR:fixture,SCENARIO:mode}})
    assert(r.stderr.includes(expected),r.stderr)
    assert.equal(r.status,expected==='approved-pending-human'?0:1)
    assert(!existsSync(join(cwd,'new file.txt')))
    const cli=(...args)=>execFileSync(process.execPath,[join(import.meta.dirname,'forge.mjs'),...args],{cwd,encoding:'utf8',env:{...process.env,FORGE_HOME:join(temp,'settings'),FORGE_CODEX:fixture,FORGE_CURSOR:fixture,SCENARIO:'recall'},stdio:'pipe'})
    if(multi){
      const dir=r.stderr.split(/\r?\n/)[0].slice('Run directory: '.length)
      const state=JSON.parse(readFileSync(join(dir,'state.json'),'utf8'))
      assert.equal(state.workers.length,2)
      assert(cli('dashboard','--once').includes('second file'))
      assert.deepEqual(JSON.parse(cli('memory')),[])
      if(mode!=='parallel'){
        assert(!existsSync(join(state.cwd,'new file.txt')))
        assert(!existsSync(join(dir,'changes.patch')))
      }else{
        assert(state.workers.every(w=>w.status==='integrated'))
        git('apply',join(dir,'changes.patch'))
        assert.equal(readFileSync(join(cwd,'second.txt'),'utf8'),'second')
        const commit=()=>{git('add','.');git('-c','user.name=Fixture','-c','user.email=test@example.test','commit','-qm','change')}
        commit()
        assert.equal(JSON.parse(cli('memory','feature')).length,1)
        assert.equal(JSON.parse(cli('memory','unrelated')).length,0)
        const next=JSON.parse(cli('run','extend feature','--',process.execPath,fixture))
        assert.equal(next.recalled.length,1)
        writeFileSync(join(cwd,'second.txt'),'changed')
        commit()
        assert.deepEqual(JSON.parse(cli('memory')),[])
      }
    }
    if(mode==='escalate')assert(JSON.parse(r.stdout).history.includes('diagnose-0'))
    if(mode==='cycle'){
      const state=JSON.parse(r.stdout)
      assert.equal(state.usage.length,3)
      assert(state.history.includes('repair-0-0'))
      assert(state.history.includes('review-1'))
      git('apply','--check',join(state.cwd,'..','changes.patch'))
      assert.equal(git('status','--porcelain'),'')
    }
  })
}

test('dashboard responds to navigation and restores terminal mode',t=>{
  const temp=mkdtempSync(join(tmpdir(),'forge display '))
  t.after(()=>rmSync(temp,{recursive:true,force:true,maxRetries:3}))
  const repo=join(temp,'demo')
  for(let i=1;i<=2;i++){
    const dir=join(runsRoot(repo),String(i).repeat(36))
    mkdirSync(dir,{recursive:true})
    writeFileSync(join(dir,'state.json'),JSON.stringify({repo,started:i,goal:'task '+i,stage:'build',history:['setup','build'],usage:[],workers:[],recalled:[{note:'project decision'}]}))
  }
  const stdin=new PassThrough()
  const modes=[]
  stdin.setRawMode=b=>modes.push(b)
  stdin.isTTY=true
  let frame=''
  const stdout={isTTY:true,columns:80,rows:24,write:v=>{frame=v}}
  dashboard(repo,false,{stdin,stdout})
  try{
    assert.match(frame,/task 2/)
    stdin.write('\x1b[C')
    assert.match(frame,/task 1/)
    stdin.write('\t')
    assert.match(frame,/WORKERS/)
    stdin.write('\t')
    assert.match(frame,/HISTORY/)
    stdin.write('\t')
    assert.match(frame,/project decision/)
    stdin.write('\x1b[D')
    assert.match(frame,/task 2/)
  }finally{stdin.write('q')}
  assert.deepEqual(modes,[true,false])
})

test('bare forge handles chat, resume, refusal, consent and build review',t=>{
  const temp=mkdtempSync(join(tmpdir(),'forge chat '))
  t.after(()=>rmSync(temp,{recursive:true,force:true,maxRetries:3}))
  const cwd=join(temp,'chat')
  mkdirSync(cwd)
  const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8'})
  git('init','-q')
  writeFileSync(join(cwd,'original'),'unchanged')
  git('add','.')
  git('-c','user.name=Fixture','-c','user.email=test@example.test','commit','-qm','initial')
  const home=join(temp,'state')
  let scenario='chat'
  const chat=(...lines)=>execFileSync(process.execPath,[join(import.meta.dirname,'forge.mjs')],{
    cwd,input:lines.concat('/exit','').join('\n'),encoding:'utf8',
    env:{...process.env,FORGE_CODEX:fixture,FORGE_CURSOR:fixture,FORGE_HOME:home,SCENARIO:scenario}
  })
  const refused=chat('Explain this project','n')
  assert(!existsSync(home))
  assert.doesNotMatch(refused,/first reply/)
  const first=chat('/help','/workers 0','/status','Hello','y','And then?','/new','Hello')
  assert.match(first,/positive integer/)
  assert.match(first,/first reply[\s\S]*resumed reply[\s\S]*first reply/)
  assert.doesNotMatch(first,/\*\*first reply\*\*/)
  const resume=chat('/resume','/ask Remember?','y')
  assert.match(resume,/resumed reply/)
  const setChecks='/test '+JSON.stringify([process.execPath,fixture])
  const declined=chat(setChecks,'Add a new file','y','n')
  assert.match(declined,/Proposed build[\s\S]*Build skipped/)
  assert(!existsSync(runsRoot(cwd)))
  const built=chat(setChecks,'Add a new file','y','y','/diff','/dashboard')
  assert.match(built,/ready for your review/)
  assert.match(built,/diff --git/)
  assert.match(built,/approved-pending-human/)
  assert.match(chat('/permissions full'),/automatic approvals/)
  scenario='full'
  const automatic=chat(setChecks,'Add a new file','/status')
  assert.match(automatic,/Starting build[\s\S]*ready for your review/)
  assert.doesNotMatch(automatic,/Build skipped|Confirmed builds/)
  const planned=chat(setChecks,'Plan how to add a new file','Go ahead','Review the changes','Fix them','/status')
  assert.match(planned,/Cursor  ·  Plan[\s\S]*Implement the preceding plan[\s\S]*Codex  ·  Review[\s\S]*Fix the findings/)
  assert.equal((planned.match(/ready for your review/g)||[]).length,2)
  const protectedTurn=chat(setChecks,'/ask Add a new file','/plan Add a new file','/new','go ahead')
  assert.doesNotMatch(protectedTurn,/Starting build/)
  assert.match(chat('/permissions ask'),/Ask before building/)
  scenario='chat'
  assert.doesNotMatch(chat('Hello','n'),/first reply/)
  assert.equal(git('status','--porcelain'),'')
})

test('interactive checks are inferred from a supported project',async t=>{
  const {detectTests}=await import('./interactive.mjs')
  const dir=mkdtempSync(join(tmpdir(),'forge checks '))
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:3}))
  assert.deepEqual(detectTests(dir),[])
  writeFileSync(join(dir,'package.json'),JSON.stringify({scripts:{test:'node --test test.mjs'}}))
  assert.deepEqual(detectTests(dir),['node','--test','test.mjs'])
  writeFileSync(join(dir,'artisan'),'')
  assert.deepEqual(detectTests(dir),['php','artisan','test'])
})

test('Windows prompt edits characters and words with inherited TERM=dumb',async t=>{
  const {createPrompt}=await import('./interactive.mjs')
  const term=process.env.TERM
  t.after(()=>{if(term===undefined)delete process.env.TERM;else process.env.TERM=term})
  process.env.TERM='dumb'
  const input=new PassThrough(),output=new PassThrough()
  input.isTTY=output.isTTY=true
  input.setRawMode=()=>{}
  output.columns=80
  const rl=createPrompt(input,output,'win32')
  t.after(()=>rl.close())
  assert.equal(process.env.TERM,'dumb')
  const submitted=[]
  rl.on('line',line=>submitted.push(line))
  const type=(...keys)=>keys.forEach(key=>input.write(key))
  type('editxx','\b','\x7f',' this','\x1b[1;5D')
  assert.equal(rl.cursor,5)
  type('only ','\x1b[D','\x1b[3~',' ','\x05','\x17','that','\r')
  assert.deepEqual(submitted,['edit only that'])
  type('\x1b[A','\x01','please ','\x05','!','\r')
  assert.equal(submitted[1],'please edit only that!')
})
test('terminal Markdown formats prose, strips injected escapes and preserves code',async()=>{
  const {markdown}=await import('./markdown.mjs')
  const source='## **Hello**\n* **A** and **B**\n`a ** b`\n```js\nx ** 2\n```'
  assert.equal(markdown(source),'Hello\n• A and B\na ** b\nx ** 2')
  assert.equal(markdown('**Important**',true),'\x1b[1mImportant\x1b[0m')
  assert.equal(markdown('\x1b[2J**Safe**'),'Safe')
  assert.equal(markdown('**Run `a ** b` now**'),'Run a ** b now')
})

test('automatic modes keep read-only constraints and resolve follow-ups',async()=>{
  const {selectMode,routedTask}=await import('./modes.mjs')
  for(const [text,prior,expected] of [
    ['What does this do?',null,'ask'],
    ['Please plan a cleaner navigation bar',null,'plan'],
    ['Review the latest patch',null,'review'],
    ['Go ahead.','plan','implement'],
    ['Fix those','review','repair'],
    ['Explain how to fix this without editing files','plan','ask'],
    ['Plan and implement a search page',null,'auto'],
    ['Review and fix everything',null,'auto'],
    ['Go ahead','ask','auto'],
    ['Please do not edit, just explain',null,'ask']
  ])assert.equal(selectMode(text,prior),expected,text)
  assert.deepEqual(routedTask('Checked the files.FORGE_BUILD\nAdd tests.'),{mode:'build',text:'Add tests.'})
  assert.deepEqual(routedTask('FORGE_REVIEW\nReview the parser.'),{mode:'review',text:'Review the parser.'})
  assert.equal(routedTask('The word FORGE_BUILD\nis mentioned in docs'),null)
  assert.equal(routedTask('FORGE_PLAN\n'),null)
})

test('starting outside Git can open a project and route a GitHub push without a build',t=>{
  const temp=mkdtempSync(join(tmpdir(),'forge open '))
  t.after(()=>rmSync(temp,{recursive:true,force:true,maxRetries:3}))
  const cwd=join(temp,'sample project')
  mkdirSync(cwd)
  const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8'})
  git('init','-q')
  git('-c','user.name=Fixture','-c','user.email=test@example.test','commit','--allow-empty','-qm','initial')
  git('remote','add','origin','https://github.com/example/fixture.git')
  const output=execFileSync(process.execPath,[join(import.meta.dirname,'forge.mjs')],{
    cwd:temp,input:'/push\n/open "sample project"\n/status\npush to github\n/open missing\n/status\n/exit\n',
    env:{...process.env,FORGE_HOME:join(temp,'state'),FORGE_CURSOR:join(temp,'missing.mjs')},encoding:'utf8'
  })
  assert.match(output,/Use \/open <project path>/)
  assert.match(output,/Clean checkout[\s\S]*example\/fixture.git[\s\S]*Push skipped/)
  assert.match(output,/Cannot open[\s\S]*Clean checkout/)
  assert(!existsSync(runsRoot(cwd)))
})
