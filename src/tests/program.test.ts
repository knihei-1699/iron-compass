import 'fake-indexeddb/auto'
import {expect,it} from 'vitest'
import {CompassDatabase} from '../db'
import {initialize} from '../db/seed'
import {program as defaults,templates} from '../db/program'
import {newWorkout,progress} from '../services/training'
import {exportBackup,restoreBackup} from '../services/backup'
import {prescription} from '../services/planning'
import {loadCatalog} from '../repositories/catalog'
import {saveWorkout} from '../repositories/workouts'

const program={...defaults,handover:[{date:'2037-12-14',rotation:'J',extra:true}]}
function session(rotation:string,date:string){
  const workout=newWorkout(templates().find(t=>t.rotation===rotation)!,'')
  return {...workout.session,date,status:'finished' as const}
}
it('臨時実施と中断を進行から除外し、週間回数だけ月曜にリセットする',()=>{
  const extra={...session('J','2037-12-14'),advance:false}
  const stopped={...session('C','2037-12-15'),interrupted:true}
  expect(progress([],program,'2037-12-14')).toEqual({weekly:1,next:'B',cycles:0})
  expect(progress([extra,stopped],program,'2037-12-16')).toEqual({weekly:1,next:'B',cycles:0})
  const rows=[extra,stopped,session('B','2037-12-17')]
  expect(progress(rows,program,'2037-12-28')).toEqual({weekly:0,next:'C',cycles:0})
  rows.push(session('C','2037-12-28'),session('J','2037-12-29'))
  expect(progress(rows,program,'2037-12-30')).toEqual({weekly:2,next:'A',cycles:1})
  expect(progress(rows.slice(3),program,'2037-12-30').cycles).toBe(0)
  expect(progress([{...extra,advance:true}],program,'2037-12-15').next).toBe('A')
})
it('任意のIDと長さで進み、別プログラムの履歴は進行させない',()=>{
  const custom={id:'custom',name:'test',initial:'X',order:['X','Y'],weekly:2}
  const first={...session('A','2027-01-01'),rotation:'X',programId:custom.id}
  const second={...first,rotation:'Y',date:'2027-01-02'}
  expect(progress([first,{...second,programId:'other'}],custom,'2027-01-03').next).toBe('Y')
  expect(progress([second,first],custom,'2027-01-03')).toEqual({weekly:2,next:'X',cycles:1})
})
it('動作品質重視の基準値を保持し、筋力向けの実績と分離する',()=>{
  const [strength,,,quality]=templates()
  expect(quality.items.map(i=>i.weightKg)).toEqual([null,null,null,null,null,0])
  quality.items[0].weightKg=50
  const workout=newWorkout(quality,'')
  expect(workout.session.exercises.map(e=>workout.sets.find(s=>s.itemId===e.id)?.weight)).toEqual([50,null,null,null,null,0])
  workout.session.status='finished'
  workout.session.date='2037-12-14'
  workout.sets.forEach(s=>Object.assign(s,{done:true,effort:5,effortType:'RIR'}))
  const plan=(t:typeof quality)=>prescription([workout],'squat','2037-12-16',t).weight(false)
  expect(plan(quality)).toBe(50)
  expect(plan(strength)).toBeNull()
  workout.session.exercises[0].quality='poor'
  expect(plan(quality)).toBe(45)
})
it('旧バックアップのメニューを退避し、中断を含め再復元できる',async()=>{
  const db=new CompassDatabase(crypto.randomUUID())
  try{
    await initialize(db)
    const snapshot=JSON.parse(await exportBackup(db))
    delete snapshot.data.settings[0].program
    delete snapshot.data.settings[0].archives
    snapshot.data.templates=snapshot.data.templates.slice(0,3)
    for(const t of snapshot.data.templates) delete t.programId
    snapshot.data.templates[0].name='個別メニュー'
    await restoreBackup(db,JSON.stringify(snapshot))
    const catalog=await loadCatalog(db)
    expect(catalog.settings.archives[0].templates[0].name).toBe('個別メニュー')
    expect(catalog.templates.map(t=>t.rotation)).toEqual(program.order)
    const workout=newWorkout(catalog.templates[1],'')
    workout.session.status='finished'
    workout.session.interrupted=true
    await saveWorkout(db,workout)
    await restoreBackup(db,await exportBackup(db))
    expect((await db.sessions.get(workout.session.id))?.interrupted).toBe(true)
  }finally{await db.delete()}
})
