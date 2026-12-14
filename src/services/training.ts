import { entity } from '../db/entity'
import {program as standard} from '../db/program'
import type {Program} from '../types'
import type { Workout, WorkoutSession, WorkoutSet, WorkoutTemplate } from '../types'
import { localDate, validDate } from '../utils/date'

export function progress(sessions:WorkoutSession[], program:Program, today=localDate()){
  const {order,initial}=program
  const monday=new Date(today+'T12:00:00')
  monday.setDate(monday.getDate()-(monday.getDay()+6)%7)
  const start=localDate(monday)
  const completed=sessions.filter(s=>s.status==='finished' && !s.interrupted && s.date<=today)
  const handover=program.handover ?? []
  const weekly=completed.filter(s=>s.date>=start).length + handover.filter(h=>h.date>=start && h.date<=today &&
    !completed.some(s=>s.date===h.date && s.rotation===h.rotation)).length
  let next=initial, cycles=0
  const covered=new Set(order.slice(0,order.indexOf(initial)))
  for(const s of completed.sort((a,b)=>a.date.localeCompare(b.date)||a.createdAt.localeCompare(b.createdAt))){
    if((s.programId ?? 'legacy')!==program.id || s.advance===false) continue
    const sequence=s.cycleOrder ?? order
    covered.add(s.rotation)
    if(s.rotation===sequence.at(-1)){
      if(sequence.every(id=>covered.has(id))) cycles++
      covered.clear()
    }
    const index=order.indexOf(s.rotation)
    if(index<0) continue
    next=order[(index+1)%order.length]
  }
  return {next,cycles,weekly}
}
export function nextRotation(sessions:WorkoutSession[], program=standard, today=localDate()){
  return progress(sessions,program,today).next
}
export function newSet(sessionId: string, itemId: string, reps: number | null = null): WorkoutSet {
  return {...entity(), sessionId, itemId, weight:null, reps, effort:null, effortType:'RIR', kind:'work', done:false}
}
export function newWorkout(template: WorkoutTemplate, gymId: string): Workout {
  const session: WorkoutSession = {...entity(), date:localDate(), name:template.name, rotation:template.rotation,
    gymId, programId:template.programId,mode:template.mode,original:template.items,status:'draft', exercises:[]}
  const sets = template.items.flatMap(item => {
    const exercise = {id:crypto.randomUUID(), exerciseId:item.exerciseId, note:'',restSeconds:item.restSeconds,cue:[item.targetRIR && '目標RIR '+item.targetRIR,item.cue].filter(Boolean).join(' · ')}
    session.exercises.push(exercise)
    return Array.from({length:item.sets}, () => ({...newSet(session.id, exercise.id, item.reps),weight:item.weightKg ?? null}))
  })
  return {session, sets}
}
export function inRange(n: unknown, min: number, max: number, integer = false): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max && (!integer || Number.isInteger(n))
}
export function validateSet(set: WorkoutSet) {
  if ((set.done || set.weight !== null) && !inRange(set.weight,0,1000)) throw Error('重量は0〜1000kgで入力してください。')
  if ((set.done || set.reps !== null) && !inRange(set.reps,1,1000,true)) throw Error('回数は1〜1000の整数で入力してください。')
  if (set.effort !== null && !inRange(set.effort,0,10)) throw Error('RPE・RIRは0〜10で入力してください。')
}
export function validateWorkout(workout: Workout) {
  if (!validDate(workout.session.date)) throw Error('有効な日付を指定してください。')
  if (!workout.session.interrupted && !workout.sets.some(set => set.done)) throw Error('保存するセットを1つ以上完了してください。')
  workout.sets.forEach(validateSet)
}
export const workSets = (sets: WorkoutSet[]) => sets.filter(set => set.done && set.kind === 'work')
export const volume = (sets: WorkoutSet[]) => workSets(sets).reduce((sum, set) => sum + (set.weight ?? 0) * (set.reps ?? 0), 0)
export const setRatings={
  form:{title:'フォーム',good:'安定',poor:'崩れあり'},
  range:{title:'可動域',good:'十分',poor:'不足'}
} as const
export function describeRatings(s:WorkoutSet){
  return [s.form && 'フォーム '+setRatings.form[s.form],s.range && '可動域 '+setRatings.range[s.range]].filter(Boolean).join(' · ')
}
export const strengthSets=(sets:WorkoutSet[])=>workSets(sets).filter(s=>!s.limited && s.range!=='poor' && !s.speed)
export function describeSet(s:WorkoutSet){
  const unit=s.load==='body'?'自重':s.load==='added'?'自重 + '+s.weight+'kg':
    s.weight+'kg'+(s.load==='single'?'（1個）':s.load==='total'?'（合計）':s.load==='unknown'?'（単位未確認）':'')
  return [s.kind==='warmup'?'アップ':s.backoff?'バックオフ':'',unit+' × '+s.reps,
    s.effort===null?'':s.effortType+' '+s.effort,s.limited?'可動域・完遂注意':'',s.speed?'速度重視':'',describeRatings(s),s.note].filter(Boolean).join(' · ')
}
export function estimatedMax(sets: WorkoutSet[]) {
  const estimates = strengthSets(sets).filter(set => set.reps !== null && set.reps <= 10)
    .map(set => (set.weight ?? 0) * (set.reps === 1 ? 1 : 1 + (set.reps ?? 0) / 30))
  return estimates.length ? Math.round(Math.max(...estimates) * 10) / 10 : null
}
