import type {CompassDatabase} from '../db'
export async function loadCatalog(db:CompassDatabase) {
  return db.transaction('r', db.tables, async () => {
    const [profile,goal,exercises,gyms,equipment,templates,records,settings] = await Promise.all([
      db.profiles.get('main'),db.goals.get('main'),db.exercises.toArray(),db.gyms.toArray(),
      db.equipment.toArray(),db.templates.orderBy('rotation').toArray(),db.records.toArray(),db.settings.get('main'),
    ])
    if (!profile || !goal || !settings || !settings.program.order.length || settings.program.order.some(id=>!templates.some(t=>t.rotation===id))) throw Error('初期設定を読み込めませんでした。')
    templates.sort((a,b)=>settings.program.order.indexOf(a.rotation)-settings.program.order.indexOf(b.rotation))
    return {profile,goal,exercises,gyms,equipment,templates,records,settings}
  })
}
