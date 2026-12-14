import type {PlanItem,Program,WorkoutTemplate} from '../types'
import {entity} from './entity'

export const program:Program={
  id:'priority-abcj',name:'Priority Full Body ABCJ',order:['A','B','C','J'],weekly:4,
  initial:'B',handover:__LOCAL_HANDOVER__
}
export const additions=[
  ['core','体幹トレーニング','体幹',''],['weighted','荷重懸垂','背中','懸垂設備'],
  ['supported','チェストサポートロウ','背中','ダンベル'],['curl','レッグカール','脚','レッグカール'],
  ['pallof','パロフプレス','体幹','ケーブル'],['backoff','デッドリフト・バックオフ','背中','バーベル'],
  ['reverse','リバースレッグプレス','脚','リバースレッグプレス'],['seated','シーテッドロウ','背中','ケーブル'],
  ['calf','カーフレイズ','脚','ダンベル'],['wrist','リストカール','前腕','ダンベル'],
  ['extension','バックエクステンション','背中','バックエクステンション台'],
  ['lat','ラットプルダウン','背中','ケーブル'],['fly','ペクトラルフライ','胸','ペクトラルフライ']
]
function item(exerciseId:string,reps:number,sets:number,minReps=reps,minSets=sets,alternative?:string):PlanItem {
  return {exerciseId,reps,sets,minReps,minSets,alternative}
}
function quality(id:string,weightKg:number|null,reps:number,sets:number,cue:string){
  return {...item(id,reps,sets),weightKg,cue}
}
function menu(rotation:string,name:string,purpose:string,intensity:string,items:PlanItem[],required:number,mode:WorkoutTemplate['mode']='strength'):WorkoutTemplate {
  return {...entity(rotation),rotation,name,purpose,intensity,mode,programId:program.id,
    items:items.map((entry,i)=>({...entry,required:i<required,restSeconds:mode==='quality'?90:i<required?180:90,targetRIR:3}))}
}
export function templates(){
  return [
    menu('A','ベンチプレス・スクワット','BIG3の筋力向上、胸部と下半身の強化','高',[
      {...item('bench',5,3,2,2),maxSets:4},item('squat',5,3,3),item('incline',10,3,6,2),
      item('pullup',10,3,6,2,'lat'),item('core',15,3,10,2)
    ],2),
    menu('B','上半身・補助筋群','背中の筋力向上、胸・肩の筋肥大と補助筋群の強化','中〜高',[
      item('weighted',8,3,5,3,'pullup'),item('supported',10,3,6,3,'row'),item('incline',12,3,6,2,'fly'),
      item('lateral',20,3,12,2),item('curl',12,3,8,2),item('pallof',15,2,10)
    ],2),
    menu('C','デッドリフト・下半身','デッドリフトと下半身・背面筋群の強化','高',[
      item('deadlift',3,3,2),item('backoff',6,1,4),item('reverse',10,3,6),
      item('seated',10,3,8,2,'row'),item('incline',10,3,6,2),item('lateral',20,3,12,2)
    ],3),
    menu('J','Jordan式トレーニング','競技補助・筋持久力・身体制御。可動域と反復出力を保ち、バスケに疲労を残さない','低〜中',[
      quality('squat',null,10,3,'約3秒で下ろし、素早く挙げる。深さを揃える。'),
      quality('shoulder',null,10,3,'1個の重量を記録。挙上速度を保つ。'),
      quality('calf',null,15,2,'両手の合計重量を記録。足首の可動域を保つ。'),
      quality('wrist',null,15,2,'片手か合計かをメモに残す。'),
      quality('extension',null,12,2,'加重分を記録。反動を抑える。'),
      quality('pullup',0,8,3,'自重は0kg。セット間の出力を揃える。')
    ],1,'quality')
  ]
}
