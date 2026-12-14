import type {CompassDatabase} from '../db'
import type {Exercise,Gym,WorkoutSession,WorkoutSet} from '../types'
import {parseBackup} from './backup'
import {saveWorkout} from '../repositories/workouts'

// The marker and the rows commit together so a later deletion stays deleted.
export async function importLocalHistory(db:CompassDatabase,read:()=>Promise<string|undefined>){
  if((await db.settings.get('main'))?.localHistoryImported) return 0
  const text=await read()
  if(!text) return 0
  return db.transaction('rw',[db.settings,db.sessions,db.sets,db.exercises,db.gyms],async()=>{
    if((await db.settings.get('main'))?.localHistoryImported) return 0
    const added=await mergeHistory(db,text,true)
    await db.settings.update('main',{localHistoryImported:true})
    return added
  })
}

// Import completed days only. Never replace existing days, profile, templates or drafts.
export async function mergeHistory(db:CompassDatabase,text:string,allowDraftDay=false){
  const data=parseBackup(text)
  const sessions=data.sessions as unknown as WorkoutSession[]
  const sets=data.sets as unknown as WorkoutSet[]
  const exercises=data.exercises as unknown as Exercise[]
  const gyms=data.gyms as unknown as Gym[]
  return db.transaction('rw',[db.sessions,db.sets,db.exercises,db.gyms],async()=>{
    let added=0
    for(const session of sessions){
      if(session.status!=='finished' || await db.sessions.get(session.id) ||
        await db.sessions.where('date').equals(session.date).and(s=>!allowDraftDay || s.status==='finished').count()) continue
      for(const item of session.exercises){
        if(!await db.exercises.get(item.exerciseId)){
          await db.exercises.add(exercises.find(e=>e.id===item.exerciseId)!)
        }
      }
      if(session.gymId && !await db.gyms.get(session.gymId)){
        await db.gyms.add(gyms.find(g=>g.id===session.gymId)!)
      }
      const rows=sets.filter(s=>s.sessionId===session.id).sort((a,b)=>(a.position ?? 0)-(b.position ?? 0))
      if((await db.sets.bulkGet(rows.map(s=>s.id))).some(Boolean)) throw Error('既存セットとIDが重複しています。')
      await saveWorkout(db,{session,sets:rows})
      added++
    }
    return added
  })
}
