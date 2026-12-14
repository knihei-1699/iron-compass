import 'fake-indexeddb/auto'
import {expect,it} from 'vitest'
import {CompassDatabase} from '../db'
import {initialize} from '../db/seed'
import {describeSet,newWorkout,volume,estimatedMax} from '../services/training'
import {exportBackup} from '../services/backup'
import {importLocalHistory,mergeHistory} from '../services/mergeHistory'
import {deleteWorkout,loadWorkouts,saveWorkout} from '../repositories/workouts'
import {personalBest} from '../services/analysis'

it('初回の履歴取り込みで当日の下書きを保持し、削除済みの実績を再追加しない',async()=>{
  const db=new CompassDatabase(crypto.randomUUID())
  try{
    await initialize(db)
    const template=(await db.templates.toArray())[0]
    const w=newWorkout(template,'')
    Object.assign(w.sets[0],{done:true,weight:20,reps:5})
    w.session.status='finished'
    await saveWorkout(db,w)
    const file=await exportBackup(db)
    await deleteWorkout(db,w.session.id)
    const draft=newWorkout(template,'')
    await saveWorkout(db,draft)
    expect(await importLocalHistory(db,async()=>file)).toBe(1)
    expect(await db.sessions.count()).toBe(2)
    await deleteWorkout(db,w.session.id)
    expect(await importLocalHistory(db,async()=>file)).toBe(0)
    expect((await loadWorkouts(db))[0].session.id).toBe(draft.session.id)
  }finally{await db.delete()}
})

it('セットごとにフォームと可動域を保存し、可動域不足のセットは筋力評価から除く',async()=>{
  const db=new CompassDatabase(crypto.randomUUID())
  try{
    await initialize(db)
    const w=newWorkout((await db.templates.toArray())[0],'')
    Object.assign(w.sets[0],{done:true,weight:100,reps:1,form:'good',range:'poor'})
    Object.assign(w.sets[1],{done:true,weight:80,reps:1,form:'poor',range:'good'})
    await saveWorkout(db,w)
    const [{sets}]=await loadWorkouts(db)
    expect(describeSet(sets[0])).toContain('フォーム 安定 · 可動域 不足')
    expect(describeSet(sets[1])).toContain('フォーム 崩れあり · 可動域 十分')
    expect(describeSet(sets[2])).not.toContain('フォーム')
    expect(estimatedMax(sets)).toBe(80)
    expect(volume(sets)).toBe(180)
  }finally{await db.delete()}
})

it('履歴のみを一度だけ追加し、注意セットの回数・メモを残して筋力評価から外す',async()=>{
  const source=new CompassDatabase(crypto.randomUUID())
  const dest=new CompassDatabase(crypto.randomUUID())
  try{
    await initialize(source)
    await initialize(dest)
    await dest.goals.update('main',{total:400})
    const w=newWorkout((await source.templates.toArray())[0],'')
    w.session.status='finished'
    Object.assign(w.sets[0],{done:true,weight:70,reps:1,limited:true,note:'部分反復'})
    Object.assign(w.sets[1],{done:true,weight:60,reps:1,speed:true})
    Object.assign(w.sets[2],{done:true,weight:50,reps:3,backoff:true})
    await saveWorkout(source,w)
    const file=await exportBackup(source)
    expect(await mergeHistory(dest,file)).toBe(1)
    expect(await mergeHistory(dest,file)).toBe(0)
    const rows=await loadWorkouts(dest)
    expect(rows).toHaveLength(1)
    expect(rows[0].sets[0]).toMatchObject({note:'部分反復',reps:1,effort:null})
    expect(volume(rows[0].sets)).toBe(280)
    expect(estimatedMax(rows[0].sets)).toBe(55)
    expect(personalBest(rows,[],w.session.exercises[0].exerciseId)).toBeNull()
    expect((await dest.goals.get('main'))?.total).toBe(400)
  }finally{await source.delete();await dest.delete()}
})
