import {join} from 'node:path'
import {writeFileSync} from 'node:fs'

export async function parallel({tasks,repo,dir,base,git,cursor,state,step,save,task}){
  state.workers=tasks.map((text,i)=>({id:i+1,task:text,status:'queued',started:Date.now()}))
  step('parallel-build')
  // Wait for every child to exit even if a sibling fails. Only integrate after all succeed.
  const results=await Promise.allSettled(state.workers.map(async w=>{
    const path=join(dir,'worker-'+w.id)
    const g=(...args)=>git(path,...args)
    try{
      git(repo,'worktree','add','--detach',path,base)
      w.status='running'
      save()
      await cursor('worker-'+w.id,'Implement only your assignment. Do not edit files owned by other workers. '+JSON.stringify({task,assignment:w.task}),false,path)
      if(g('rev-parse','HEAD').trim()!==base||g('branch','--show-current').trim())throw Error('Worker changed HEAD')
      g('add','-A','--','.')
      const diff=(...args)=>g('diff','--cached','--no-renames','--no-ext-diff','--no-textconv',...args,base)
      w.files=diff('--name-only','-z').split('\0').filter(Boolean)
      if(!w.files.length)throw Error('No changes from worker '+w.id)
      const patch=join(dir,'worker-'+w.id+'.patch')
      writeFileSync(patch,diff('--binary','--full-index','--src-prefix=a/','--dst-prefix=b/'))
      w.status='ready'
      return patch
    }catch(e){
      w.status='failed'
      w.error=e.message
      throw e
    }finally{
      w.finished=Date.now()
      save()
    }
  }))
  const failed=results.find(r=>r.status==='rejected')
  if(failed)throw failed.reason
  step('integrate')
  const paths=new Map()
  for(const w of state.workers){
    for(const name of w.files){
      const key=name.normalize('NFC').toLowerCase()
      if(paths.has(key))throw Error('Worker overlap on '+name+' between '+paths.get(key)+' and '+w.id+'. Patches retained.')
      paths.set(key,w.id)
    }
  }
  const patches=results.map(r=>r.value)
  git(state.cwd,'apply','--index','--check',...patches)
  git(state.cwd,'apply','--index',...patches)
  for(const w of state.workers)w.status='integrated'
  save()
}
