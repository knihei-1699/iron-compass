import {useState} from 'react'
import type {FormEvent, ReactNode} from 'react'
import {Download, Plus, Upload} from 'lucide-react'
import {NumberInput,TextInput,move} from '../components/ui'
import {db} from '../db'
import {entity} from '../db/seed'
import {settingsRepository} from '../repositories/settings'
import {setRatings} from '../services/training'
import {mergeHistory} from '../services/mergeHistory'
import {csvCell,download,exportBackup,parseBackup,restoreBackup} from '../services/backup'
import {localDate,validDate} from '../utils/date'
import {requiredEquipment,planMinutes} from '../services/planning'
import {liftLabels,lifts} from '../types'
import type {AppSettings,Exercise,Gym,GymEquipment,PersonalRecord,TrainingGoal,UserProfile,Workout,WorkoutTemplate} from '../types'
const repository = settingsRepository(db)
type Run = (action:()=>Promise<unknown>, message?:string)=>void
interface Props {
  profile:UserProfile; goal:TrainingGoal; records:PersonalRecord[]; exercises:Exercise[]; gyms:Gym[];
  equipment:GymEquipment[]; templates:WorkoutTemplate[]; settings:AppSettings; history:Workout[]; run:Run;
}
function Panel({title,children}: {title:string;children:ReactNode}) {
  return <details className="card settings-panel"><summary>{title}</summary>{children}</details>
}
function SaveForm({children,save}: {children:ReactNode;save:()=>void}) {
  function submit(event:FormEvent) {event.preventDefault(); save()}
  return <form onSubmit={submit}>{children}<button className="primary" type="submit">保存</button></form>
}
function MasterRow({name,extra,onSave,onDelete}: {
  name:string; extra?:string; onSave:(name:string,extra:string)=>void; onDelete:()=>void
}) {
  const [label,setLabel] = useState(name)
  const [detail,setDetail] = useState(extra ?? '')
  return <div className="master-row">
    <TextInput label="名前" value={label} onChange={setLabel}/>
    {extra !== undefined && <TextInput label="部位" value={detail} onChange={setDetail}/>}
    <div className="actions"><button disabled={!label.trim() || (extra !== undefined && !detail.trim())} onClick={() => onSave(label.trim(),detail.trim())}>保存</button>
      {name && <button onClick={onDelete}>削除</button>}</div>
  </div>
}
function ProgramForm({settings,templates,run}:Props){
  const [program,setProgram]=useState(settings.program)
  const [code,setCode]=useState('')
  const [name,setName]=useState('')
  const save=(next:AppSettings['program'],menus:WorkoutTemplate[],archives=settings.archives)=>run(async()=>{
    if(!next.name.trim() || !Number.isInteger(next.weekly) || next.weekly<1 || next.weekly>30 ||
       !next.order.length || new Set(next.order).size!==next.order.length || next.order.some(id=>!id.trim() || id.length>30))
      throw Error('プログラム名・週間目標・重複のないメニューIDを確認してください。')
    await db.transaction('rw',db.settings,db.templates,db.sessions,async()=>{
      if(await db.sessions.where('status').equals('draft').count()) throw Error('記録を終了してから変更してください。')
      await db.templates.clear()
      await db.templates.bulkAdd(menus)
      await repository.saveSettings({...settings,program:next,archives})
    })
  },'プログラムを保存しました。')
  const switchTo=(entry:AppSettings['archives'][number])=>save(entry.program,entry.templates,
    [...settings.archives.filter(a=>a.program.id!==entry.program.id),{program:settings.program,templates}])
  return <>
    <TextInput label="プログラム名" value={program.name} onChange={name=>setProgram({...program,name})}/>
    <NumberInput label="週間目標（回）" min={1} max={30} value={program.weekly} onChange={weekly=>setProgram({...program,weekly:weekly ?? 0})}/>
    <p>実施順 · {program.order.join(' → ')}</p>
    {program.order.map((id,i)=><div key={id} className="split"><b>{id}</b><div className="actions">
      <button disabled={!i} onClick={()=>setProgram({...program,order:move(program.order,i,-1)})}>上へ</button>
      <button disabled={i===program.order.length-1} onClick={()=>setProgram({...program,order:move(program.order,i,1)})}>下へ</button>
      <button disabled={program.order.length===1} onClick={()=>{
        const order=program.order.filter(x=>x!==id)
        setProgram({...program,order,initial:program.initial===id?order[0]:program.initial})
      }}>外す</button>
    </div></div>)}
    <TextInput label="追加するメニューID" value={code} onChange={setCode}/>
    <button disabled={!code.trim() || program.order.includes(code.trim())} onClick={()=>{setProgram({...program,order:[...program.order,code.trim()]});setCode('')}}>追加</button>
    <details><summary>実施日の引継ぎ（任意）</summary>
      <p>実績のセットは作成しません。反映するにはサイクルを保存してください。</p>
      {program.handover?.map((h,i)=><p key={i}>{h.date} · {h.rotation} {h.extra && '臨時'}</p>)}
      <label>引継ぎJSON<input type="file" accept=".json,application/json" onChange={e=>{
        const file=e.target.files?.[0]
        e.target.value=''
        if(file) void file.text().then(text=>{
          const rows=JSON.parse(text)
          if(!Array.isArray(rows) || !rows.every(h=>h && validDate(h.date) && program.order.includes(h.rotation) &&
            (h.extra===undefined || typeof h.extra==='boolean'))) throw Error()
          setProgram({...program,handover:rows.map(({date,rotation,extra})=>({date,rotation,extra}))})
        }).catch(()=>alert('実施日とメニューIDの形式を確認してください。'))
      }}/></label>
    </details>
    <label>開始位置（進行記録がない場合）<select value={program.initial} onChange={e=>setProgram({...program,initial:e.target.value})}>
      {program.order.map(id=><option key={id}>{id}</option>)}</select></label>
    <button className="primary" onClick={()=>{
      if(templates.some(t=>!program.order.includes(t.rotation)) && !confirm('外したメニューの設定を削除します。実績は残ります。保存しますか？')) return
      save(program,program.order.map(rotation=>templates.find(t=>t.rotation===rotation) ??
        {...entity(),rotation,programId:program.id,name:rotation,items:[]}))
    }}>サイクルを保存</button>
    <h3>プログラム切り替え</h3>
    <TextInput label="新しいプログラム名" value={name} onChange={setName}/>
    <button disabled={!name.trim()} onClick={()=>{
      const id=crypto.randomUUID()
      switchTo({program:{...settings.program,id,name:name.trim(),handover:undefined,initial:settings.program.order[0]},
        templates:templates.map(t=>({...t,programId:id}))})
    }}>保存済みの構成を複製して開始</button>
    {settings.archives.map(a=><button key={a.program.id} onClick={()=>switchTo(a)}>{a.program.name} に戻す</button>)}
  </>
}
function TemplateForm({template,exercises,run}: {template:WorkoutTemplate;exercises:Exercise[];run:Run}) {
  const [value,setValue] = useState(template)
  const [addition,setAddition] = useState('')
  return <SaveForm save={() => run(async () => {
    if (!value.name.trim() || value.items.some(i => !Number.isInteger(i.sets) || i.sets < 1 || i.sets > 30 || !Number.isInteger(i.reps) || i.reps < 1 || i.reps > 1000)) throw Error('名称・セット数・回数を確認してください。')
    await repository.saveTemplate({...value,name:value.name.trim()})
  }, 'メニューを保存しました。')}>
    <TextInput label={'メニュー ' + template.rotation} value={value.name} onChange={name => setValue({...value,name})}/>
    <TextInput label="目的" value={value.purpose ?? ''} onChange={purpose=>setValue({...value,purpose})}/>
    <TextInput label="強度" value={value.intensity ?? ''} onChange={intensity=>setValue({...value,intensity})}/>
    <label>評価方針<select value={value.mode ?? 'strength'} onChange={e=>setValue({...value,mode:e.target.value as WorkoutTemplate['mode']})}>
      <option value="strength">筋力・筋肥大</option><option value="quality">動作品質・持久力</option></select></label>
    <p>上から優先順 · 約 {planMinutes(value.items.map(i=>({...i,restSeconds:i.restSeconds ?? 120})))} 分</p>
    {value.items.map((item,index) => {
      const patch = (data:Partial<typeof item>) => setValue({...value,items:value.items.map((entry,i) => i === index ? {...entry,...data}:entry)})
      return <div className="master-row" key={index}>
        <strong>{exercises.find(ex => ex.id === item.exerciseId)?.name}</strong>
        {item.minReps && <p>目安 {item.minReps===item.reps?'':item.minReps+'〜'}{item.reps}回 × {item.minSets && item.minSets!==(item.maxSets ?? item.sets)?item.minSets+'〜':''}{item.maxSets ?? item.sets}セット</p>}<div className="form-grid">
          <NumberInput label="目標重量 kg" value={item.weightKg ?? null} onChange={weightKg=>patch({weightKg})} min={0} max={1000} step="any"/>
          <NumberInput label="休憩（秒）" value={item.restSeconds ?? null} onChange={v=>patch({restSeconds:v ?? undefined})} min={30} max={600}/>
          <NumberInput label="目標RIR" value={item.targetRIR ?? null} onChange={v=>patch({targetRIR:v ?? undefined})} min={2} max={5}/>
          <TextInput label="動作の注意点" value={item.cue ?? ''} onChange={cue=>patch({cue})}/>
          <label>区分<select value={item.required?'main':'sub'} onChange={e=>patch({required:e.target.value==='main'})}><option value="main">必須</option><option value="sub">省略可</option></select></label>
          <label>代替種目<select value={item.alternative ?? ''} onChange={e=>patch({alternative:e.target.value || undefined})}><option value="">なし</option>{exercises.filter(e=>e.id!==item.exerciseId).map(e=><option value={e.id} key={e.id}>{e.name}</option>)}</select></label>
          <NumberInput label="セット" value={item.sets} onChange={sets => patch({sets:sets ?? 0,minSets:undefined,maxSets:undefined})} min={1} max={30}/>
          <NumberInput label="回数" value={item.reps} onChange={reps => patch({reps:reps ?? 0,minReps:undefined})} min={1} max={1000}/>
        </div><div className="actions">
          <button type="button" disabled={index === 0} onClick={() => setValue({...value,items:move(value.items,index,-1)})}>上へ</button>
          <button type="button" disabled={index === value.items.length - 1} onClick={() => setValue({...value,items:move(value.items,index,1)})}>下へ</button>
          <button type="button" onClick={() => setValue({...value,items:value.items.filter((_,i) => i !== index)})}>削除</button>
        </div>
      </div>
    })}
    <div className="split"><label>種目を追加<select value={addition} onChange={e => setAddition(e.target.value)}><option value="">種目を選択</option>{exercises.map(ex => <option key={ex.id} value={ex.id}>{ex.name}</option>)}</select></label>
    <button type="button" disabled={!addition} onClick={() => {setValue({...value,items:[...value.items,{exerciseId:addition,sets:3,reps:10}]}); setAddition('')}}><Plus size={17}/>追加</button></div>
  </SaveForm>
}
function EquipmentRow({item,run}: {item:GymEquipment;run:Run}) {
  const [value,setValue] = useState(item)
  return <div className="master-row">
    <TextInput label="設備名" value={value.name} onChange={name => setValue({...value,name})}/>
    <label className="check"><input type="checkbox" checked={value.available} onChange={e => setValue({...value,available:e.target.checked})}/>利用可能</label>
    <div className="actions"><button disabled={!value.name.trim()} onClick={() => run(() => repository.saveEquipment({...value,name:value.name.trim()}),'設備を保存しました。')}>保存</button>
      <button onClick={() => run(() => repository.removeEquipment(item.id),'設備を削除しました。')}>削除</button></div>
  </div>
}
function ExerciseEquipment({exercise,run}: {exercise:Exercise;run:Run}) {
  const required=requiredEquipment(exercise)
  const [value,setValue]=useState(required?.join('、') ?? '')
  const save=()=>run(()=>repository.saveExercise({...exercise,requiredEquipment:[...new Set(value.split(/[、,，]/)
    .map(part=>part.trim()).filter(Boolean))]}),'必須設備を保存しました。')
  return <div className="master-row">
    <TextInput label="必須設備（読点区切り）" value={value} onChange={setValue}/>
    <p className="muted">{required===null ? '設備未設定。設定するまで提案の対象外です。' : '空欄で保存すると設備不要になります。'}</p>
    <button onClick={save}>{value.trim() ? '必須設備を保存' : '設備不要として保存'}</button>
  </div>
}
export function Settings(props:Props) {
  const {records,exercises,gyms,equipment,templates,history,run} = props
  const [profile,setProfile] = useState(props.profile)
  const [goal,setGoal] = useState(props.goal)
  const [interval,setIntervalValue] = useState<number|null>(props.settings.interval)
  const [best,setBest] = useState({bench:records.find(r => r.exerciseId === 'bench')?.weight ?? null, squat:records.find(r => r.exerciseId === 'squat')?.weight ?? null, deadlift:records.find(r => r.exerciseId === 'deadlift')?.weight ?? null} as Record<typeof lifts[number], number | null>)
  const [exerciseKey,resetExercise] = useState(0)
  const [gymKey,resetGym] = useState(0)
  const [backup,setBackup] = useState<{name:string; text:string; sessions:number}>()
  const [paste,setPaste]=useState('')
  const [fileOutput,setFileOutput]=useState<File>()
  const [fileStatus,setFileStatus]=useState('')
  const previewBackup=(name:string,text:string)=>{
    const data=parseBackup(text)
    setBackup({name,text,sessions:data.sessions.length})
    setFileStatus('JSONを検証しました。内容を確認して復元できます。')
  }
  return <>
    <Panel title="プロフィール・トレーニング方針"><SaveForm save={() => run(async () => {
      if (profile.height < 50 || profile.height > 300 || profile.weight < 10 || profile.weight > 600) throw Error('身長と体重を確認してください。')
      await repository.saveProfile(profile)
    },'プロフィールを保存しました。')}>
      <div className="form-grid"><NumberInput label="身長 cm" value={profile.height || null} onChange={height => setProfile({...profile,height:height ?? 0})} min={50} max={300} step="any"/>
      <NumberInput label="体重 kg" value={profile.weight || null} onChange={weight => setProfile({...profile,weight:weight ?? 0})} min={10} max={600} step="any"/></div>
      {([['experience','トレーニング歴'],['purpose','目的'],['priorities','優先部位'],['policy','トレーニング方針']] as const).map(([key,label]) =>
        <TextInput key={key} label={label} value={profile[key]} multiline={key !== 'experience'} onChange={v => setProfile({...profile,[key]:v})}/>)}
    </SaveForm></Panel>
    <Panel title="BIG3 目標・自己ベスト"><SaveForm save={() => run(async () => {
      if (goal.total < 1 || goal.total > 3000) throw Error('BIG3の目標重量を入力してください。')
      await repository.saveGoal(goal,best)
    },'目標と自己ベストを保存しました。')}>
      <NumberInput label="BIG3 合計目標 kg" value={goal.total || null} onChange={total => setGoal({...goal,total:total ?? 0})} min={1} max={3000} step="any"/>
      {lifts.map(lift => <div key={lift} className="master-row"><b>{liftLabels[lift]}</b><div className="form-grid">
        <NumberInput label="登録自己ベスト kg" value={best[lift]} onChange={weight => setBest({...best,[lift]:weight})} min={0} max={1000} step="any"/>
        <NumberInput label="目標重量 kg" value={goal.targets[lift]} onChange={weight => setGoal({...goal,targets:{...goal.targets,[lift]:weight}})} min={1} max={1000} step="any"/>
      </div></div>)}
    </SaveForm></Panel>
    <Panel title="ジム・設備">
      <MasterRow key={gymKey} name="" onDelete={() => {}} onSave={name => run(async () => {await repository.saveGym({...entity(),name}); resetGym(k => k+1)},'ジムを追加しました。')}/>
      {gyms.map(gym => <details key={gym.id} className="master-row"><summary>{gym.name}</summary>
        <MasterRow name={gym.name} onSave={name => run(() => repository.saveGym({...gym,name}),'ジムを更新しました。')}
          onDelete={() => {if (confirm('このジムと設備を削除しますか？')) run(() => repository.removeGym(gym.id),'ジムを削除しました。')}}/>
        {equipment.filter(item => item.gymId === gym.id).map(item => <EquipmentRow key={item.id} item={item} run={run}/>)}
        <button onClick={() => run(() => repository.saveEquipment({...entity(),gymId:gym.id,name:'新しい設備',available:true}),'設備を追加しました。')}><Plus size={17}/>設備を追加</button>
      </details>)}
    </Panel>
    <Panel title="種目マスター">
      <MasterRow key={exerciseKey} name="" extra="" onDelete={() => {}} onSave={(name,muscle) => run(async () => {await repository.saveExercise({...entity(),name,muscle}); resetExercise(k => k+1)},'種目を追加しました。')}/>
      {exercises.map(ex => <details key={ex.id} className="master-row"><summary>{ex.name}</summary><MasterRow name={ex.name} extra={ex.muscle}
        onSave={(name,muscle) => run(() => repository.saveExercise({...ex,name,muscle}),'種目を更新しました。')}
        onDelete={() => {if (confirm('この種目を削除しますか？')) run(() => repository.removeExercise(ex.id),'種目を削除しました。')}}/>
        <ExerciseEquipment exercise={ex} run={run}/></details>)}
    </Panel>
    <Panel title="プログラム・サイクル"><ProgramForm key={props.settings.updatedAt} {...props}/></Panel>
    <Panel title="メニュー・種目設定">
      {templates.map(template => <details className="master-row" key={props.settings.program.id+template.id}><summary>{template.rotation} · {template.name}</summary><TemplateForm {...{template,exercises,run}}/></details>)}
    </Panel>
    <Panel title="インターバルタイマー"><SaveForm save={() => run(async () => {
      if (interval === null || !Number.isInteger(interval) || interval < 5 || interval > 3600) throw Error('5〜3600秒の整数を入力してください。')
      await repository.saveSettings({...props.settings,interval})
    },'タイマーを保存しました。')}><NumberInput label="休憩時間（秒）" value={interval} onChange={setIntervalValue} min={5} max={3600}/></SaveForm></Panel>
    <section className="card">
      <h2>アプリとデータ</h2>
      <p>バージョン {__APP_VERSION__}</p>
      <p>データはこの端末とブラウザー内に保存されます。PCとiPhoneは自動同期されません。端末間の移行にはJSONバックアップを使ってください。</p>
    </section>
    <Panel title="バックアップ・データ出力"><div className="actions">
      <button onClick={() => run(async () => {
        setFileOutput(new File([await exportBackup(db)],'iron-compass-backup-' + localDate() + '.json',{type:'application/json'}))
        setFileStatus('')
      })}><Download size={18}/>JSON バックアップ</button>
      <button onClick={() => {
        const rows = [['日付','メニュー','ジム','種目','種類','重量kg','回数','強度方式','強度','メモ','セットメモ','重量区分','可動域・完遂注意','速度重視','フォーム','可動域'],...history.flatMap(w => w.session.exercises.flatMap(item =>
          w.sets.filter(s => s.itemId === item.id && s.done).map(s => [w.session.date,w.session.name,gyms.find(g => g.id === w.session.gymId)?.name,
            exercises.find(ex => ex.id === item.exerciseId)?.name,s.kind==='warmup'?'ウォームアップ':s.backoff?'バックオフ':'本セット',s.weight,s.reps,s.effort===null?'':s.effortType,s.effort,item.note,s.note,s.load,s.limited,s.speed,s.form && setRatings.form[s.form],s.range && setRatings.range[s.range]])))]
        setFileOutput(new File(['\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')],
          'iron-compass-' + localDate() + '.csv',{type:'text/csv'}))
        setFileStatus('')
      }}><Download size={18}/>CSV 出力</button>
    </div>
    {fileOutput && <div className="master-row">
      <p>{fileOutput.name}</p>
      <div className="actions">
        <button onClick={()=>download(fileOutput)}>ダウンロード</button>
        {typeof navigator.share==='function' && navigator.canShare?.({files:[fileOutput]}) &&
          <button onClick={()=>{void navigator.share({files:[fileOutput]}).catch((e:unknown)=>{
            if (!(e instanceof Error) || e.name!=='AbortError') setFileStatus('共有できませんでした。ダウンロードをお試しください。')
          })}}>共有・ファイルに保存</button>}
      </div>
    </div>}
    <label>履歴だけ追加（JSON）<input type="file" accept=".json,application/json" onChange={e=>{
      const file=e.target.files?.[0]
      e.target.value=''
      if(file) run(async()=>{
        const count=await mergeHistory(db,await file.text())
        setFileStatus(count+'日分の履歴を追加しました。登録済みの日は変更していません。')
      })
    }}/></label>
    <p>同じ日付の記録と下書きはスキップします。プロフィールや設定は変わりません。</p>
    <label><span><Upload size={16}/> JSON 復元ファイル</span><input type="file" accept=".json,application/json" onChange={e => {
      const file = e.target.files?.[0]
      e.target.value = ''
      setBackup(undefined)
      setFileStatus('')
      if (file) run(async () => {
        previewBackup(file.name,await file.text())
      })
    }}/></label>
    <details><summary>ファイルを選べない場合はJSONを貼り付け</summary>
      <TextInput label="バックアップJSON" value={paste} onChange={value=>{setPaste(value);setBackup(undefined);setFileStatus('')}} multiline/>
      <button disabled={!paste.trim()} onClick={()=>{setBackup(undefined);setFileStatus('');run(async()=>previewBackup('貼り付けたバックアップ',paste))}}>貼り付けたJSONを検証</button>
    </details>
    {fileStatus && <p role="status">{fileStatus}</p>}
    {backup && <div className="feedback"><p>{backup.name} ／ セッション {backup.sessions} 件。</p>
      <p><strong>復元すると、この端末の全データが置き換わります。</strong> 下書きやAI回答も含まれます。必要に応じて現在のデータを先にバックアップしてください。</p>
      <button onClick={() => {if (confirm('この端末の記録、設定、下書き、AI回答を置き換えます。復元しますか？')) run(async () => {
        await restoreBackup(db,backup.text)
        window.location.reload()
      })}}>復元する</button></div>}
    </Panel>
  </>
}
