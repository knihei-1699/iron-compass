import {Fragment,useState} from 'react'
import {ArrowDown, ArrowUp, Check, ChevronDown, MessageSquare, MessageSquareText, Plus, Timer, Trash2} from 'lucide-react'
import {Card, TextInput, move} from '../components/ui'
import {newSet, setRatings, validateSet} from '../services/training'
import {planMinutes} from '../services/planning'
import {useTimer} from '../hooks/useTimer'
import type {Exercise, Gym, Rotation, Workout, WorkoutSet, WorkoutTemplate} from '../types'

export function Training({workout, history, exercises, gyms, templates, rotation, interval, start, change, finish, discard}: {
  workout:Workout | undefined; history:Workout[]; exercises:Exercise[]; gyms:Gym[]; templates:WorkoutTemplate[];
  rotation:Rotation; interval:number; start:(template:WorkoutTemplate,gymId:string)=>void;
  change:(workout:Workout)=>void; finish:(interrupted:boolean,advance:boolean)=>void; discard:()=>void
}) {
  const [selected,setSelected] = useState(rotation)
  const [gym,setGym] = useState(gyms[0]?.id ?? '')
  const [addition,setAddition] = useState('')
  const [error,setError] = useState<{id:string;message:string}>()
  const [expanded,setExpanded] = useState<string>()
  const [noteId,setNoteId] = useState<string>()
  const timer = useTimer()
  const preview=templates.find(t=>t.rotation===selected)
  if (!workout) return <Card><h2>メニューを選択</h2><div className="form-grid">
    <label>メニュー<select value={selected} onChange={e => setSelected(e.target.value as Rotation)}>{templates.map(t => <option key={t.id} value={t.rotation}>{t.name}</option>)}</select></label>
    <label>ジム<select value={gym} onChange={e => setGym(e.target.value)}><option value="">指定なし</option>{gyms.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
    </div>
    {preview && <>
      <p>{preview.purpose} · 強度 {preview.intensity ?? '未設定'} · 約 {planMinutes(preview.items.map(i=>({...i,restSeconds:i.restSeconds ?? interval})))} 分</p>
      {preview.items.map((i,n)=><p key={n}>
        {i.required?'必須':'省略可'} · {exercises.find(e=>e.id===i.exerciseId)?.name} · {i.weightKg!=null && (i.weightKg===0?'自重 ':i.weightKg+'kg ')}
        {i.minReps && i.minReps<i.reps?i.minReps+'〜':''}{i.reps}回 × {i.minSets && i.minSets!==(i.maxSets ?? i.sets)?i.minSets+'〜':''}{i.maxSets ?? i.sets}セット
        {i.alternative && ' ／ 代替 '+exercises.find(e=>e.id===i.alternative)?.name}
      </p>)}
    </>}
    <button className="primary" onClick={() => {const template = templates.find(t => t.rotation === selected); if (template) start(template,gym)}}>記録を開始</button></Card>
  const {session,sets} = workout
  const result=session.interrupted?'stop':(session.advance ?? (session.status==='finished' || session.rotation===rotation))?'advance':'keep'
  function complete(set:WorkoutSet,next:WorkoutSet|undefined,rest:number){
    try {
      validateSet({...set,done:!set.done})
      change({session,sets:sets.map(s=>{
        if(s.id===set.id) return {...s,done:!s.done}
        if(!set.done && s.id===next?.id && !s.done && s.kind===set.kind && s.weight===null)
          return {...s,weight:set.weight}
        return s
      })})
      setError(undefined)
      if(!set.done) timer.start(rest)
    } catch(e) {setError({id:set.id,message:(e as Error).message})}
  }
  const patchSet = (set:WorkoutSet, patch:Partial<WorkoutSet>) => change({...workout,sets:sets.map(s => s.id === set.id ? {...s,...patch} : s)})
  const patchExercises = (items:typeof session.exercises) => change({session:{...session,exercises:items},sets:sets.filter(set => items.some(item => item.id === set.itemId))})
  return <>
    <Card className="training-head"><div className="split"><div><h2>{session.name}</h2><span className="muted">{session.status === 'draft' ? '入力内容を自動保存' : '履歴を編集中'}</span></div>
      <button onClick={() => timer.remaining ? timer.stop() : timer.start(interval)}><Timer size={18}/>{timer.remaining ? Math.floor(timer.remaining / 60) + ':' + String(timer.remaining % 60).padStart(2,'0') : '休憩開始'}</button></div>
      <div className="form-grid"><label>実施日<input type="date" value={session.date} onChange={e => {if (e.target.value) change({...workout,session:{...session,date:e.target.value}})}}/></label>
      <label>ジム<select value={session.gymId} onChange={e => change({...workout,session:{...session,gymId:e.target.value}})}><option value="">指定なし</option>{gyms.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label></div>
    </Card>
    {session.exercises.map((item,index) => {
      const prior = history.filter(w => (w.session.mode==='quality')===(session.mode==='quality') && w.session.id !== session.id && w.session.date <= session.date)
        .map(w => w.sets.filter(s => s.done && s.kind === 'work' && w.session.exercises.some(ex => ex.id === s.itemId && ex.exerciseId === item.exerciseId)))
        .find(group => group.length)
      const rows=sets.filter(s=>s.itemId===item.id)
      const work=rows.filter(s=>s.kind==='work')
      const name=exercises.find(ex => ex.id === item.exerciseId)?.name ?? '種目'
      return <Card key={item.id} className="exercise-card">
        <div className="exercise-heading">
          <div><h3>{name}</h3><small>{rows.filter(s=>s.done).length} / {rows.length} 完了</small></div>
          <button aria-label={name+'を上に移動'} disabled={index===0} onClick={()=>patchExercises(move(session.exercises,index,-1))}><ArrowUp size={18}/></button>
          <button aria-label={name+'を下に移動'} disabled={index===session.exercises.length-1} onClick={()=>patchExercises(move(session.exercises,index,1))}><ArrowDown size={18}/></button>
          <button className="remove-exercise" aria-label={name+'を削除'} onClick={()=>{
            const done=rows.filter(s=>s.done).length
            if(!confirm('この記録から「'+name+'」を削除しますか？'+(done?'\n完了済みの'+done+'セットも削除されます。':''))) return
            patchExercises(session.exercises.filter(ex=>ex.id!==item.id))
          }}><Trash2 size={16}/>削除</button>
        </div>
        <p>{item.cue && item.cue+' · '}休憩 {item.restSeconds ?? interval} 秒</p>
        {prior && <p>前回 {prior.map(s=>s.weight+'kg × '+s.reps).join(' / ')}</p>}
        <div className="set-grid set-header" aria-hidden="true"><span>組</span><span>重量 kg</span><span>回数</span><span>強度</span><span>完了</span><span>メモ</span></div>
        {rows.map((set,i)=>{
          const previous=prior?.[work.indexOf(set)]
          const open=expanded===set.id
          const editingNote=noteId===set.id
          const hasNote=!!(set.note?.trim() || set.form || set.range)
          const label=name+' '+(i+1)+'セット目'
          function field(key:'weight'|'reps'|'effort',title:string){
            return <input type="number" aria-label={label+' '+title} min={key==='reps'?1:0} max={key==='effort'?10:1000}
              inputMode={key==='reps'?'numeric':'decimal'} step={key==='reps'?1:'any'} placeholder="–"
              enterKeyHint={key==='effort'?'done':'next'} value={set[key] ?? ''}
              onFocus={e=>e.currentTarget.select()}
              onKeyDown={e=>{
                if(e.key!=='Enter') return
                e.preventDefault()
                const inputs=e.currentTarget.parentElement?.querySelectorAll('input')
                if(key==='effort') e.currentTarget.blur()
                else inputs?.[key==='weight'?1:2].focus()
              }}
              onChange={e=>patchSet(set,{[key]:e.target.value===''?null:e.target.valueAsNumber,done:key==='effort' && set.done})}/>
          }
          return <Fragment key={set.id}>
            <div className={'set-grid set'+(set.done?' done':'')} role="group" aria-label={label}>
              <button className="set-number" aria-label={label+' の設定'} aria-expanded={open} onClick={()=>setExpanded(open?undefined:set.id)}>
                {set.kind==='warmup'?'W':set.backoff?'B':i+1}<ChevronDown size={12}/>
              </button>
              {field('weight','重量 kg')}
              {field('reps','回数')}
              <select aria-label={label+' 強度の種類'} value={set.effortType} onChange={e=>patchSet(set,{effortType:e.target.value as WorkoutSet['effortType']})}>
                <option>RIR</option><option>RPE</option>
              </select>
              {field('effort',set.effortType)}
              <button aria-label="セット完了" aria-pressed={set.done} className={set.done?'primary':''}
                onClick={()=>complete(set,rows[i+1],item.restSeconds ?? interval)}><Check size={20}/></button>
              <button className={'note-toggle'+(hasNote?' filled':'')} aria-label={label+'のメモ・フォーム・可動域'+(hasNote?'（入力あり）':'')}
                aria-expanded={editingNote} onClick={()=>setNoteId(editingNote?undefined:set.id)}>
                {hasNote?<MessageSquareText size={18}/>:<MessageSquare size={18}/>}
              </button>
            </div>
            {editingNote && <div className="set-details">
              {(['form','range'] as const).map(key=>{
                const rating=setRatings[key]
                return <div className="rating-row" key={key} role="group" aria-label={label+'の'+rating.title}>
                  <span>{rating.title}</span>
                  {([undefined,'good','poor'] as const).map(value=>
                    <button key={value ?? 'unset'} aria-pressed={set[key]===value} onClick={()=>patchSet(set,{[key]:value})}>
                      {value?rating[value]:'未評価'}
                    </button>)}
                </div>
              })}
              <div className="set-note">
              <textarea rows={2} aria-label={label+'のメモ'} placeholder={(i+1)+'セット目のメモ'}
                value={set.note ?? ''} onChange={e=>patchSet(set,{note:e.target.value})}/>
              <button onClick={()=>setNoteId(undefined)}>閉じる</button>
              </div>
            </div>}
            {error?.id===set.id && <p role="alert" className="feedback error">{error.message}</p>}
            {open && <div className="actions row-options">
              <select aria-label={label+' 区分'} value={set.backoff?'backoff':set.kind} onChange={e=>patchSet(set,{kind:e.target.value==='warmup'?'warmup':'work',backoff:e.target.value==='backoff'})}>
                <option value="work">本セット</option><option value="warmup">ウォームアップ</option><option value="backoff">バックオフ</option>
              </select>
              {previous && <button onClick={()=>{patchSet(set,{weight:previous.weight,reps:previous.reps,done:false});setExpanded(undefined)}}>前回値</button>}
              <button aria-label="セットを削除" onClick={()=>change({...workout,sets:sets.filter(s=>s.id!==set.id)})}><Trash2 size={16}/></button>
              <label className="check"><input type="checkbox" checked={!!set.limited} onChange={e=>patchSet(set,{limited:e.target.checked})}/>可動域・完遂注意</label>
              <label className="check"><input type="checkbox" checked={!!set.speed} onChange={e=>patchSet(set,{speed:e.target.checked})}/>速度重視</label>
            </div>}
          </Fragment>
        })}
        <div className="actions set-tools">
          <button onClick={()=>change({...workout,sets:[...sets,newSet(session.id,item.id)]})}><Plus size={16}/>セット</button>
          {prior && <button disabled={!work.some((s,i)=>!s.done && prior[i])} onClick={()=>change({session,sets:sets.map(s=>{
            const prev=prior[work.indexOf(s)]
            return prev && !s.done ? {...s,weight:prev.weight,reps:prev.reps} : s
          })})}>未完了に前回値</button>}
        </div>
        <details><summary>種目全体のメモ・動作品質{(item.note || item.quality) && '（入力あり）'}</summary>
        <label>総合評価（速度・反復出力を含む）<select value={item.quality ?? ''} onChange={e=>patchExercises(session.exercises.map(ex=>ex.id===item.id?{...ex,quality:e.target.value as typeof item.quality || undefined}:ex))}>
          <option value="">未評価</option><option value="good">維持・改善</option><option value="poor">低下あり（次回は負荷を抑える）</option>
        </select></label>
        <TextInput label="種目メモ" value={item.note} onChange={note => patchExercises(session.exercises.map(ex => ex.id === item.id ? {...ex,note} : ex))}/>
        </details>
      </Card>
    })}
    <Card><div className="split"><label>追加する種目<select value={addition} onChange={e => setAddition(e.target.value)}><option value="">種目を選択</option>{exercises.map(ex => <option key={ex.id} value={ex.id}>{ex.name}</option>)}</select></label>
    <button disabled={!addition} onClick={() => {const id = crypto.randomUUID(); change({session:{...session,exercises:[...session.exercises,{id,exerciseId:addition,note:''}]},sets:[...sets,newSet(session.id,id)]}); setAddition('')}}><Plus size={18}/>追加</button></div></Card>
    <Card><label>終了時の扱い<select value={result} onChange={e=>change({...workout,session:{...session,interrupted:e.target.value==='stop',advance:e.target.value==='advance'}})}>
      <option value="advance">完了 · {session.rotation} の次へ進む</option>
      <option value="keep">臨時完了 · サイクルを進めない</option>
      <option value="stop">中断 · 実績のみ保存</option>
    </select></label><p>一部の種目を省略した場合も完了を選べます。</p></Card>
    <div className="actions bottom-actions"><button onClick={discard}>{session.status === 'finished' ? '編集をキャンセル' : '下書きを破棄'}</button><button className="primary" onClick={()=>finish(result==='stop',result==='advance')}>トレーニングを保存</button></div>
  </>
}
