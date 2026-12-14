import type { CompassDatabase } from '.'
import {program,templates,additions} from './program'
import {entity} from './entity'
export {entity}

export async function initialize(db: CompassDatabase) {
  await db.transaction('rw', db.tables, async () => {
    const settings=await db.settings.get('main')
    if(settings?.program) return
    const old=await db.templates.orderBy('rotation').toArray()
    const archives=old.length ? [{program:{id:'legacy',name:'旧プログラム',weekly:old.length,
      order:old.map(t=>t.rotation),initial:old[0].rotation},templates:old}] : []
    for(const [id,name,muscle,equipment] of additions){
      if(!await db.exercises.get(id)) await db.exercises.add({...entity(id),name,muscle,requiredEquipment:equipment?[equipment]:[]})
    }
    await db.templates.clear()
    await db.templates.bulkAdd(templates())
    await db.settings.put({...entity('main'),interval:120,...settings,program,archives})
    if(settings) return
    await db.profiles.add({...entity('main'), height:170, weight:70, experience:'',
      purpose:'', priorities:'',
      policy:'フォーストレップ禁止。コンディションとフォームに合わせて重量を調整する。'})
    await db.goals.add({...entity('main'), total:300, targets:{bench:null,squat:null,deadlift:null}})
    await db.exercises.bulkAdd([
      ['bench','ベンチプレス','胸'], ['squat','バックスクワット','脚'], ['deadlift','デッドリフト','背中'],
      ['incline','インクラインダンベルプレス','胸'], ['pullup','懸垂','背中'],
      ['row','ダンベルロー','背中'], ['lateral','サイドレイズ','肩'],
      ['split','ブルガリアンスクワット','脚'], ['shoulder','ダンベルショルダープレス','肩'],
    ].map(([id,name,muscle]) => ({...entity(id),name,muscle})))
    await db.gyms.add({...entity('sample-gym'),name:'サンプルジム'})
    await db.equipment.bulkAdd(['バーベル','ダンベル'].map(name => ({...entity(),gymId:'sample-gym',name,available:true})))
  })
}
