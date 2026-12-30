import 'fake-indexeddb/auto'
import {test,expect} from 'vitest'
import {listClips,saveClip} from '../src/storage/clips'
import {capture,generate,race} from '@gravelday/shared'
test('12 lap FIFO',async()=>{
 const r=capture(race(generate()),[])
 for(let i=1;i<=14;i++)await saveClip(r,String(i))
 expect((await listClips()).map(c=>c.stageName)).toEqual(Array.from({length:12},(_,j)=>String(14-j)))
})
