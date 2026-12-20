"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BarChart3, CalendarDays, Check, ChevronRight, PenLine, Plus, Search, Sparkles, Trash2 } from "lucide-react";
import { api, CATEGORIES, EMOTIONS, errorText, localDate, Memory, ReportData, User } from "./data";
import { Issue, LoadState, Modal, Title, useRemote } from "./ui";
import { Capsule, categoryIcons, emotionColor } from "./visuals";

type InterviewMode = "quick" | "full";
type InterviewData = {mode:InterviewMode; answers:Record<string,string>; pronoun:string; tone:string; year_goal:string};
type InterviewResponse = {questions:string[]; draft:Partial<InterviewData>};

type InterviewActions = {onCreated:(user:User)=>void; openChat:()=>void; openHome:()=>void};

export function Interview({firstRun, ...actions}: InterviewActions & {firstRun:boolean}) {
  const [mode, setMode] = useState<InterviewMode|null>(null);
  return <>
    <Title label="INTERVIEW" title="2026年の分身をつくる" description="あなたの言葉と記録から、今の自分を未来に残します。" />
    {firstRun && !mode && <div className="notice"><span>まずは3問のインタビューから始められます。写真は後から追加できます。</span><button className="text-link" onClick={actions.openHome}>後で作る</button></div>}
    {mode ? <InterviewFlow key={mode} mode={mode} leave={() => setMode(null)} {...actions} /> :
      <div className="cards two">
        <article className="panel padded select-card"><span className="mini-icon"><Sparkles size={22} /></span><h2>クイックインタビュー</h2><p>3つの質問から、今年の挑戦や来年の目標を残す。</p><button className="button primary" onClick={() => setMode("quick")}>3問で始める <ArrowRight size={17} /></button></article>
        <article className="panel padded select-card"><span className="mini-icon"><PenLine size={22} /></span><h2>フルインタビュー</h2><p>20の基本質問と、回答に応じた6つの追加質問。</p><button className="button secondary" onClick={() => setMode("full")}>26問で始める <ArrowRight size={17} /></button></article>
      </div>}
  </>;
}

const creationStages = ["あなたの2026年を振り返っています", "思い出を整理しています", "あなたらしさを形にしています", "2026年のあなたが誕生しました"];

type FlowProps = InterviewActions & {mode:InterviewMode; leave:()=>void};

function InterviewFlow({mode, ...props}: FlowProps) {
  const remote = useRemote<InterviewResponse>("/personas/interview/" + mode);
  if (!remote.result) return <LoadState issue={remote.issue} retry={remote.retry} />;
  return <InterviewEditor mode={mode} initial={remote.result} {...props} />;
}

function InterviewEditor({mode, initial, leave, onCreated, openChat, openHome}: FlowProps & {initial:InterviewResponse}) {
  const [data, setData] = useState<InterviewData>({mode, answers:{}, pronoun:"私", tone:"", year_goal:"", ...initial.draft});
  const [questions, setQuestions] = useState(initial.questions);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [stage, setStage] = useState<number|null>(null);
  const [created, setCreated] = useState<User|null>(null);
  const reviewing = index === questions.length;

  async function save(next:number, skip = false) {
    const nextData = skip ? {...data, answers:{...data.answers, [index]:""}} : data;
    setBusy(true); setError("");
    try {
      const response = await api<{questions:string[]}>("/personas/interview", "PUT", nextData);
      setQuestions(response.questions); setData(nextData); setIndex(next); setStatus("下書きを保存しました。");
    } catch (failure) {setError(errorText(failure));}
    finally {setBusy(false);}
  }

  async function create() {
    setBusy(true); setStage(0); setError("");
    const start = Date.now();
    const timer = setInterval(() => setStage(value => Math.min(2, (value ?? 0) + 1)), 440);
    try {
      const result = await api<User>("/personas/create", "POST", data);
      await new Promise(resolve => setTimeout(resolve, Math.max(0, 1320 - (Date.now() - start))));
      onCreated(result); setCreated(result); setStage(3);
    } catch (failure) {setStage(null); setError(errorText(failure));}
    finally {clearInterval(timer); setBusy(false);}
  }

  if (stage !== null) return <section className="hero creation"><Capsule /><div className="hero-copy">
    <p className="hero-label"><Sparkles size={16} /> 分身AIの作成</p><h2 role="status">{creationStages[stage]}</h2>
    {created && <div className="actions">
      <button className="button hero-button" onClick={openChat}>分身AIと話す <ArrowRight size={17} /></button>
      <button className="button hero-button" onClick={openHome}>ホームに戻る</button>
    </div>}
  </div></section>;

  return <section className="panel padded flow">
    <div className="split"><button className="text-link" onClick={() => index === 0 ? leave() : setIndex(index-1)} disabled={busy}><ArrowLeft size={17} /> 戻る</button>
      <small className="muted">{reviewing ? "回答の確認" : (index + 1) + " / " + questions.length}</small></div>
    <progress value={Math.min(index+1,questions.length)} max={questions.length} aria-label="インタビューの進捗" />
    <Issue message={error} /><p className="muted" role="status">{status}</p>
    {reviewing ? <div className="form">
      <h2>回答と話し方を確認</h2>
      <div className="review-list">{questions.map((question,i) => <button key={i} className="review-line" onClick={() => setIndex(i)}><span><b>{question}</b><small>{data.answers[i] || "未回答"}</small></span><PenLine size={16} /></button>)}</div>
      <div className="field-grid"><label>一人称<input maxLength={80} value={data.pronoun} onChange={event => setData({...data,pronoun:event.target.value})} /></label>
        <label>口調<input maxLength={80} placeholder="例　穏やかで率直" value={data.tone} onChange={event => setData({...data,tone:event.target.value})} /></label></div>
      <label>2026年に立てていた目標（任意）<input maxLength={700} value={data.year_goal} onChange={event => setData({...data,year_goal:event.target.value})} /></label>
      <button className="button primary" disabled={busy || !Object.values(data.answers).some(value => value.trim())} onClick={() => void create()}><Sparkles size={17} /> 分身AIを作成</button>
    </div> : <div className="form">
      <label className="question">{questions[index]}<textarea rows={6} maxLength={700} value={data.answers[index] || ""} placeholder="あなたの言葉で書いてみましょう" onChange={event => setData({...data,answers:{...data.answers,[index]:event.target.value}})} /></label>
      <div className="split wrap"><button className="text-link" disabled={busy} onClick={() => void save(index)}>下書きを保存</button>
        <div className="actions"><button className="button secondary" disabled={busy} onClick={() => void save(index+1,true)}>スキップ</button><button className="button primary" disabled={busy} onClick={() => void save(index+1)}>{index+1 === questions.length ? "回答を確認" : "次の質問へ"} <ArrowRight size={17} /></button></div>
      </div>
    </div>}
  </section>;
}

export function Memories({items, update, createNow, closeCreate, initialId, year, setYear}: {year:number; setYear:(year:number)=>void; items:Memory[]; update:(items:Memory[])=>void; createNow:boolean; closeCreate:()=>void; initialId?:string}) {
  const [query, setQuery] = useState("");
  const [month, setMonth] = useState(0);
  const [mode, setMode] = useState<"timeline"|"month">("timeline");
  const [editor, setEditor] = useState<Memory|null|undefined>(() => items.find(item => item.id === initialId));
  const [deleting, setDeleting] = useState<Memory|null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const currentYear = new Date().getFullYear();
  const years = [...new Set([2026, currentYear, year, ...items.map(item => Number(item.date.slice(0,4)))])].sort((a,b) => b-a);
  const yearItems = items.filter(item => Number(item.date.slice(0,4)) === year);
  const matching = yearItems.filter(item => (item.title + " " + item.body).toLowerCase().includes(query.trim().toLowerCase()) && (!month || +item.date.slice(5,7) === month));
  const close = () => {setEditor(undefined); closeCreate();};
  const upsert = (saved:Memory) => {update([...items.filter(item => item.id !== saved.id), saved].sort((a,b) => b.date.localeCompare(a.date))); close();};

  async function remove() {
    if (!deleting) return;
    setBusy(true); setError("");
    try {await api("/memories/" + deleting.id, "DELETE"); update(items.filter(item => item.id !== deleting.id)); setDeleting(null);}
    catch (failure) {setError(errorText(failure));}
    finally {setBusy(false);}
  }

  return <>
    <Title label="MEMORIES" title={year + "年の思い出"} description="その年の出来事を記録し、分身AIとの会話に残せます。" />
    <div className="panel padded">
      <div className="filter-bar"><label>対象年度<select value={year} onChange={event => setYear(Number(event.target.value))}>
        {years.map(value => <option key={value} value={value}>{value}年</option>)}
      </select></label><label className="search"><Search size={18} /><input aria-label="思い出を検索" value={query} onChange={event => setQuery(event.target.value)} placeholder="タイトルや本文で検索" /></label>
        <select aria-label="月で絞り込む" value={month} onChange={event => setMonth(+event.target.value)}><option value="0">すべての月</option>{Array.from({length:12}, (_,i) => <option key={i} value={i+1}>{i+1}月</option>)}</select>
        <div className="form-switch compact"><button className={mode === "timeline" ? "selected" : ""} onClick={() => setMode("timeline")}>時系列</button><button className={mode === "month" ? "selected" : ""} onClick={() => setMode("month")}>月別</button></div>
        <button className="button primary" onClick={() => setEditor(null)} disabled={year > currentYear}><Plus size={17} /> 思い出を追加</button>
      </div>
      {matching.length ? matching.map((item,index) => {
        const Icon = categoryIcons[item.category];
        return <div key={item.id}>
          {mode === "month" && item.date.slice(0,7) !== matching[index-1]?.date.slice(0,7) && <h3 className="month-group">{+item.date.slice(5,7)}月</h3>}
          <div className="memory-row">
            <button className="memory-open" onClick={() => setEditor(item)}><span className={"memory-icon memory-icon-" + (index % 3)}><Icon size={20} /></span><span><b>{item.title}</b><small>{item.body}</small></span></button>
            <span className="metadata">{localDate(item.date)} ・ {item.category}</span><span className="tag">{item.emotion}</span>
            <button className="icon-button" aria-label={item.title + "を削除"} onClick={() => {setDeleting(item); setError("");}}><Trash2 size={17} /></button>
          </div>
        </div>;
      }) : <div className="empty"><CalendarDays size={26} /><p>{yearItems.length ? "条件に合う思い出がありません。" : "思い出を登録すると、ここに表示されます。"}</p></div>}
    </div>
    {year <= currentYear && (editor !== undefined || createNow) && <MemoryEditor year={year} initial={editor || null} close={close} save={upsert} />}
    {deleting && <Modal title="思い出を削除" close={() => {if (!busy) setDeleting(null);}}><p>「{deleting.title}」を削除しますか？</p><Issue message={error} />
      <div className="actions"><button className="button secondary" disabled={busy} onClick={() => setDeleting(null)}>キャンセル</button><button className="button danger" disabled={busy} onClick={() => void remove()}>削除する</button></div>
    </Modal>}
  </>;
}

function MemoryEditor({initial, close, save, year}: {year:number; initial:Memory|null; close:()=>void; save:(item:Memory)=>void}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const today = new Date();
  const date = today.getFullYear() === year ? [year, String(today.getMonth()+1).padStart(2,"0"), String(today.getDate()).padStart(2,"0")].join("-") : year + "-01-01";
  return <Modal title={initial ? "思い出を編集" : "思い出を追加"} close={() => {if (!busy) close();}}>
    <form className="form" onSubmit={async event => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      const data = {...Object.fromEntries(values), public:initial?.public || false, emotion:values.get("emotion") || null};
      setError(""); setBusy(true);
      try {save(await api<Memory>("/memories" + (initial ? "/" + initial.id : ""), initial ? "PUT" : "POST", data));}
      catch (failure) {setError(errorText(failure));}
      finally {setBusy(false);}
    }}>
      <label>タイトル<input autoFocus name="title" required maxLength={50} defaultValue={initial?.title} /></label>
      <div className="field-grid"><label>発生日<input type="date" name="date" required min={year + "-01-01"} max={year + "-12-31"} defaultValue={initial?.date || date} /></label>
      <label>カテゴリ<select name="category" defaultValue={initial?.category || "その他"}>{CATEGORIES.map(item => <option key={item}>{item}</option>)}</select></label></div>
      <label>本文<textarea name="body" rows={5} maxLength={5000} required defaultValue={initial?.body} /></label>
      <label>感情<select name="emotion" defaultValue={initial?.emotion || ""}><option value="">自動で判定する</option>{EMOTIONS.map(item => <option key={item}>{item}</option>)}</select></label>
      <Issue message={error} /><button className="button primary" disabled={busy}><Check size={17} />{busy ? "保存中…" : "保存する"}</button>
    </form>
  </Modal>;
}

export function Report() {
  const {result,issue,retry} = useRemote<ReportData>("/reports/year");
  const [trend,setTrend] = useState("喜び");
  const counts = result?.emotion_months.map(value => value[trend] || 0) || [];
  const max = Math.max(1,...counts);
  return <><Title label="YEAR IN REVIEW" title="2026年の振り返り" description="1年の記録から、残した出来事とその時の気持ちを振り返る。" />
    {!result ? <LoadState issue={issue} retry={retry} /> : <div className="cards two">
      <section className="panel padded report-card"><div className="panel-kicker"><span className="mini-icon"><BarChart3 size={19} /></span><h2>月ごとの思い出</h2></div>
        <p className="report-number">{result.total}<small>件の思い出</small></p>
        <div className="mini-chart report-chart" aria-label={result.months.map((value,i) => (i+1) + "月 " + value + "件").join("、")}>
          {result.months.map((value,i) => <div key={i} title={(i+1) + "月 " + value + "件"}><i className={value ? "filled" : ""} style={{height:(value ? 24 + value/Math.max(1,...result.months)*60 : 7) + "%"}} /><small>{i+1}月</small></div>)}
        </div>
      </section>
      <section className="panel padded report-card"><h2>感情の分布</h2>{EMOTIONS.map(emotion => <div className="emotion-row" key={emotion}><span>{emotion}</span><span className="emotion-track"><i style={{width:((result.emotions[emotion] || 0) / (result.total || 1) * 100) + "%",background:emotionColor[emotion]}} /></span><b>{result.emotions[emotion] || 0}</b></div>)}</section>
      <section className="panel padded report-card"><div className="panel-header"><h2>月別の感情</h2><select aria-label="表示する感情" value={trend} onChange={event => setTrend(event.target.value)}>{EMOTIONS.map(emotion => <option key={emotion}>{emotion}</option>)}</select></div>
        <div className="mini-chart report-chart" aria-label={counts.map((value,i) => (i+1) + "月 " + value + "件").join("、")}>{counts.map((value,i) => <div key={i} title={(i+1) + "月 " + value + "件"}><i style={{height:(value ? 24 + value / max * 60 : 7) + "%",background:value ? emotionColor[trend] : undefined}} /><small>{i+1}月</small></div>)}</div>
      </section>
      <section className="panel padded report-card"><h2>よく登場する言葉</h2><div className="tags">{result.keywords.map(([word,n]) => <span className="tag" key={word}>{word} ・ {n}</span>)}</div>{!result.keywords.length && <p className="muted">思い出を登録すると表示されます。</p>}</section>
      <section className="panel padded report-card"><h2>挑戦と目標</h2>{result.challenges.map(item => <p className="goal-line" key={item}><ChevronRight size={16} /> {item}</p>)}<dl><dt>2026年の目標</dt><dd>{result.year_goal || "未記録"}</dd><dt>来年の目標</dt><dd>{result.next_goal || "未記録"}</dd></dl></section>
    </div>}
  </>;
}
