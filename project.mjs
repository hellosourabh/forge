import {readFileSync,readdirSync,existsSync} from 'node:fs'
import {join,dirname,basename} from 'node:path'
import {execFileSync} from 'node:child_process'

export const runsRoot=repo=>join(dirname(repo),'.forge-runs',basename(repo))
export function runs(repo){
  const root=runsRoot(repo)
  if(!existsSync(root))return []
  const items=[]
  for(const id of readdirSync(root)){
    if(!/^[a-f0-9-]{36}$/.test(id))continue
    try{
      const s=JSON.parse(readFileSync(join(root,id,'state.json'),'utf8'))
      if(s.repo===repo)items.push({...s,id})
    }catch{} // A legacy or incomplete run may have no readable snapshot.
  }
  return items.sort((a,b)=>b.started-a.started)
}

// Reuse only reviewed changes that actually landed and still match this checkout.
export function memory(repo,query){
  const git=(...args)=>execFileSync('git',args,{cwd:repo,stdio:['ignore','pipe','ignore'],encoding:'utf8'})
  const words=s=>new Set(s.toLowerCase().match(/[\p{L}\p{N}_]{3,}/gu)??[])
  const keys=words(query??'')
  const found=[],seen=new Set()
  for(const s of runs(repo)){
    if(s.stage!=='approved-pending-human'||!s.memory||!s.files?.length)continue
    const terms=words([s.goal,s.memory,...s.files].join(' '))
    const score=[...keys].filter(w=>terms.has(w)).length
    if(query&&!score)continue
    try{
      git('merge-base','--is-ancestor',s.base,'HEAD')
      git('--literal-pathspecs','diff','--quiet',s.tree,'HEAD','--',...s.files)
    }catch{continue}
    if(seen.has(s.memory))continue
    seen.add(s.memory)
    found.push({id:s.id,note:s.memory,files:s.files,score})
  }
  return found.sort((a,b)=>b.score-a.score)
}
