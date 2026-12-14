export interface Entity { id: string; createdAt: string; updatedAt: string }
export type Rotation = string
export interface Program {
  id:string; name:string; weekly:number; order:string[]; initial:string
  handover?:{date:string;rotation:string;extra?:boolean}[]
}
export const lifts = ['bench', 'squat', 'deadlift'] as const
export type Lift = typeof lifts[number]
export interface UserProfile extends Entity {
  height: number; weight: number; experience: string; purpose: string; priorities: string; policy: string
}
export interface TrainingGoal extends Entity { total: number; targets: Record<Lift, number | null> }
export interface Exercise extends Entity { name: string; muscle: string; requiredEquipment?:string[] }
export interface Gym extends Entity { name: string }
export interface GymEquipment extends Entity { gymId: string; name: string; available: boolean }
export interface PlanItem { exerciseId: string; sets: number; reps: number; minSets?:number; maxSets?:number; minReps?:number; weightKg?:number|null; required?:boolean; alternative?:string; restSeconds?:number; targetRIR?:number; cue?:string }
export interface WorkoutTemplate extends Entity { name: string; rotation: Rotation; items: PlanItem[]; programId?:string; mode?:'quality'|'strength'; purpose?:string; intensity?:string }
export interface SessionExercise { sourceName?:string; id: string; exerciseId: string; note: string; cue?:string; quality?:'good'|'poor'; restSeconds?:number }
export interface WorkoutSession extends Entity {
  sourceTotals?:{reps:number;volume:number}; venue?:string; condition?:{fatigue:number;pain:string;sports:string}; cycleOrder?:string[]; programId?:string; advance?:boolean; interrupted?:boolean; mode?:WorkoutTemplate['mode']; original?:PlanItem[]
  date: string; rotation: Rotation; name: string; gymId: string; status: 'draft' | 'finished'; exercises: SessionExercise[]
}
export interface WorkoutSet extends Entity {
  form?:'good'|'poor'; range?:'good'|'poor'
  note?:string; backoff?:boolean; limited?:boolean; speed?:boolean
  load?:'body'|'added'|'single'|'total'|'unknown'
  sessionId: string; itemId: string; position?: number; weight: number | null; reps: number | null;
  effort: number | null; effortType: 'RPE' | 'RIR'; kind: 'work' | 'warmup'; done: boolean
}
export interface Workout { session: WorkoutSession; sets: WorkoutSet[] }
export interface ReadinessCheck extends Entity {
  date: string; minutes: number; gymId: string; sleep: number; fatigue: number;
  soreness: string; pain: string; request: string
}
export interface PersonalRecord extends Entity { exerciseId: string; weight: number }
export interface CoachingRecommendation extends Entity { name: string; items: PlanItem[] }
export interface AppSettings extends Entity { localHistoryImported?:boolean; interval: number; program:Program; archives:{program:Program;templates:WorkoutTemplate[]}[] }
export const liftLabels: Record<Lift, string> = {bench:'ベンチプレス',squat:'スクワット',deadlift:'デッドリフト'}
