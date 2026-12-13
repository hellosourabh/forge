import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'

const home=process.env.FORGE_HOME||join(homedir(),'.forge')
const file=join(home,'permissions.json')

export function permissions(mode){
  if(!mode){
    if(!existsSync(file))return 'ask'
    const saved=JSON.parse(readFileSync(file,'utf8'))
    return saved.mode==='full'?'full':'ask'
  }
  if(!['ask','full'].includes(mode))throw Error('Use permissions ask or permissions full.')
  mkdirSync(home,{recursive:true,mode:0o700})
  writeFileSync(file,JSON.stringify({mode})+'\n',{mode:0o600})
  return mode
}

export function permissionLabel(mode){
  return mode==='full'?'Full access  ·  automatic approvals  ·  no sandbox':'Ask before building'
}

export function cursorFlags(mode,trust){
  if(mode==='full')return ['--trust','--force','--sandbox','disabled','--approve-mcps']
  return trust?['--trust']:[]
}

export function codexFlags(mode){
  return mode==='full'?['--dangerously-bypass-approvals-and-sandbox']:['--sandbox','read-only']
}
