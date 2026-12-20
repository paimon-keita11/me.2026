"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, AudioLines, ChevronRight, Compass, MessageCircle, Send, Sparkles, Square, ThumbsDown, ThumbsUp, Trash2, UsersRound } from "lucide-react";
import { api, ChatMessage, Encounter, errorText, Memory, PublicPersona, Section, User } from "./data";
import { Issue, LoadState, Modal, Title, useRemote } from "./ui";
import { Avatar } from "./visuals";
import type { Snapshot } from "./community";

const time = (date:string) => new Intl.DateTimeFormat("ja-JP",{hour:"2-digit",minute:"2-digit"}).format(new Date(date.endsWith("Z") || /[+-][0-9]{2}:[0-9]{2}$/.test(date) ? date : date + "Z"));

export function Chat({user,year,setYear,items,openMemory,go,provider}: {user:User; year:number; setYear:(value:number)=>void; items:Memory[]; openMemory:(id:string)=>void; go:(page:Section)=>void; provider?:string}) {
  const query = "?year=" + year;
  const years = useRemote<number[]>("/community/me");
  const profile = useRemote<Snapshot>("/community/me/" + year);
  const future = year > new Date().getFullYear();
  const remote = useRemote<ChatMessage[]>(future ? null : "/chats" + query);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [clearing, setClearing] = useState(false);
  const [busy, setBusy] = useState(false);
  const thread = useRef<HTMLDivElement>(null);
  const name = profile.result?.display_name || user.profile.name;
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [remote.result, pending]);
  async function send(text:string) {
    if (busy || !text.trim()) return;
    setError(""); setBusy(true); setPending(text.trim()); setDraft("");
    try {remote.setResult(await api<ChatMessage[]>("/chats/send","POST",{year,message:text.trim()}));}
    catch (failure) {setDraft(text); setError(errorText(failure));}
    finally {setPending(""); setBusy(false);}
  }
  async function rate(id:string, rating:"up"|"down") {
    setError("");
    try {
      await api("/chats/messages/" + id + "/feedback","PUT",{rating});
      remote.setResult(current => current?.map(item => item.id === id ? {...item,rating} : item) || []);
    } catch (failure) {setError(errorText(failure));}
  }
  return <>
    <Title label="MY TALK" title={year + "年の自分と話す"} description="その年に記録した経験や価値観をもとに、分身AIが応答します。" />
    <div className="panel padded community-year">
      <label>会話する年度<select value={year} disabled={busy} onChange={event => setYear(Number(event.target.value))}>
        {[...new Set([2026, year, ...(years.result || [])])].sort((a,b) => b-a).map(value => <option key={value} value={value}>{value}年</option>)}
      </select></label>
      {years.issue && <LoadState issue={years.issue} retry={years.retry} />}
    </div>
    {future ? <section className="panel padded empty"><p>未来の年度はプロフィールを記録できます。</p><button className="button secondary" onClick={() => go("community")}>年度プロフィールを開く</button></section> :
      !profile.result ? <LoadState issue={profile.issue} retry={profile.retry} /> :
      !profile.result.id && !(year === 2026 && user.persona) ? <section className="panel padded empty"><AudioLines size={30} /><p>この年度のプロフィールを保存すると、分身AIと話せます。</p><button className="button primary" onClick={() => go("community")}>年度プロフィールを開く <ArrowRight size={17} /></button></section> :
      !remote.result ? <LoadState issue={remote.issue} retry={remote.retry} /> : <section className="panel chat">
      <header className="chat-head"><Avatar name={name} image={year === 2026 ? user.profile.avatar : undefined} /><div><b>{name}の分身</b><small>{year}年の分身AI · {provider === "adaption" ? "Adaption Stack（RAG）" : provider === "mock" ? "モック応答" : "AI接続を確認中"}</small></div>
      <button className="icon-button" aria-label="チャット履歴を削除" disabled={busy || !remote.result.length} onClick={() => setClearing(true)}><Trash2 size={19} /></button></header>
      <div className="thread" ref={thread} role="log" aria-label="会話履歴">
        {!remote.result.length && !pending && <div className="empty"><Sparkles size={26} /><p>どんなことを聞いてみたいですか？</p><button className="button secondary" onClick={() => void send(year + "年に挑戦したことを教えて。")}>{year}年に挑戦したことを聞く</button></div>}
        {remote.result.map(item => <div className={"bubble-line " + item.role} key={item.id}>
          <div className="bubble"><small>{item.role === "ai" ? "分身AI" : "あなた"} ・ {time(item.created_at)}</small><p>{item.text}</p>
            {!!item.citations?.length && <details><summary>回答の根拠</summary>{item.citations.map(citation => {
              const source = items.find(memory => memory.id === citation.id);
              return <div key={citation.id}>{source ? <button className="text-link" onClick={() => openMemory(source.id)}>{citation.title} · {source.date}</button> : citation.title}</div>;
            })}</details>}
            {item.role === "ai" && <div className="rate"><button className="icon-button" aria-pressed={item.rating === "up"} aria-label="役に立った" onClick={() => void rate(item.id,"up")}><ThumbsUp size={15} /></button>
            <button className="icon-button" aria-pressed={item.rating === "down"} aria-label="役に立たなかった" onClick={() => void rate(item.id,"down")}><ThumbsDown size={15} /></button></div>}
          </div></div>)}
        {pending && <><div className="bubble-line user"><div className="bubble"><small>送信中</small><p>{pending}</p></div></div><div className="typing" role="status"><span /><span /><span /> 分身AIが応答を作成中</div></>}
      </div>
      <Issue message={error} />
      <form className="chat-compose" onSubmit={event => {event.preventDefault(); void send(draft);}}>
        <input aria-label="メッセージ" value={draft} onChange={event => setDraft(event.target.value)} maxLength={2000} placeholder="メッセージを書く…" />
        <button className="button primary" aria-label="送信する" disabled={busy || !draft.trim()}><Send size={17} /> 送信</button>
      </form>
    </section>}
    {clearing && <Modal title="チャット履歴を削除" close={() => {if (!busy) setClearing(false);}}><p>{year}年の会話履歴を削除しますか？</p><Issue message={error} />
      <div className="actions"><button className="button secondary" disabled={busy} onClick={() => setClearing(false)}>キャンセル</button><button className="button danger" disabled={busy} onClick={async () => {
        setBusy(true); setError("");
        try {await api("/chats" + query,"DELETE"); remote.setResult([]); setClearing(false);}
        catch (failure) {setError(errorText(failure));}
        finally {setBusy(false);}
      }}>削除する</button></div>
    </Modal>}
  </>;
}

export function Discover({onChat,onEncounter}: {onChat:(person:PublicPersona)=>void;onEncounter:(person:PublicPersona)=>void}) {
  const {result,issue,retry} = useRemote<PublicPersona[]>("/personas");
  const [selected, setSelected] = useState<PublicPersona|null>(null);
  return <>
    <Title label="DISCOVER" title="分身を探索" description="公開された分身から、共通の話題や新しい出会いを見つける。" />
    {!result ? <LoadState issue={issue} retry={retry} /> : !result.length ? <div className="panel padded empty"><Compass size={28} /><p>現在、公開されている分身はありません。</p></div> :
      <div className="cards three">{result.map((person,i) => <article className="panel padded person-card" key={person.id}>
        <Avatar name={person.profile.name} image={person.profile.avatar} color={i} /><h2>{person.profile.name}</h2><p className="muted">{person.profile.occupation || "公開プロフィール"}</p>
        {person.profile.bio && <p>{person.profile.bio}</p>}{person.challenge && <p className="challenge"><Sparkles size={16} />{person.challenge}</p>}
        <div className="tags">{person.profile.hobbies?.map((hobby,index) => <span className="tag" key={index}>{hobby}</span>)}</div>
        {!!person.common.length && <small>共通の話題　{person.common.join("、")}</small>}
        <button className="text-link" onClick={() => setSelected(person)}>プロフィールを見る <ChevronRight size={17} /></button>
      </article>)}</div>}
    {selected && <Modal title={selected.profile.name + "の分身AI"} close={() => setSelected(null)}>
      <p>{selected.profile.bio}</p>{selected.challenge && <p><b>2026年の挑戦</b>　{selected.challenge}</p>}
      {selected.goal && <p><b>来年の目標</b>　{selected.goal}</p>}
      {selected.memories.length > 0 && <><h3>公開された思い出</h3>{selected.memories.map(memory => <details className="public-memory" key={memory.id}><summary>{memory.title}</summary><p>{memory.body}</p></details>)}</>}
      <div className="actions wrap"><button className="button primary" onClick={() => onChat(selected)}><MessageCircle size={17} /> トークする</button>
        {selected.mode === "encounters" && <button className="button secondary" onClick={() => onEncounter(selected)}><UsersRound size={17} /> AI同士で交流</button>}</div>
    </Modal>}
  </>;
}

const THEMES = ["2026年に挑戦したこと","今年一番頑張ったこと","趣味","仕事","来年の目標","最近興味のある技術"];
const statuses = {running:"交流中", completed:"完了", stopped:"停止済み", timed_out:"時間切れ", failed:"応答エラー"};

export function Encounters({user,initial,openSettings}: {user:User;initial:PublicPersona|null;openSettings:()=>void}) {
  const roster = useRemote<PublicPersona[]>("/personas");
  const list = useRemote<Encounter[]>("/encounters");
  const [target,setTarget] = useState(initial?.id || "");
  const [theme,setTheme] = useState(THEMES[0]);
  const [selected,setSelected] = useState<Encounter|null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const attempt = useRef("");
  const permission = user.publication.mode === "encounters";
  const active = list.result?.find(item => item.status === "running");
  const session = active || selected || list.result?.[0] || null;
  const runId = active?.id;
  const disabled = !permission || busy || !!active;

  useEffect(() => {
    if (!runId || !permission) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const next = await api<Encounter>("/encounters/" + runId + "/step","POST",undefined,controller.signal);
        list.setResult(items => items?.map(item => item.id === next.id ? next : item) || [next]);
        if (next.status !== "running") setSelected(next);
      } catch (failure) {
        if (failure instanceof Error && failure.name === "AbortError") return;
        setError(errorText(failure)); list.retry();
      }
    },650);
    return () => {clearTimeout(timer); controller.abort();};
  }, [runId, active, permission, list.setResult]);

  async function start(event:React.FormEvent) {
    event.preventDefault();
    if (!target || disabled) return;
    setBusy(true); setError("");
    try {
      attempt.current ||= crypto.randomUUID();
      const next = await api<Encounter>("/encounters/start","POST",{target,theme,request_key:attempt.current});
      list.setResult(items => [next, ...(items || []).filter(item => item.id !== next.id)]);
      setSelected(next); attempt.current = "";
    } catch (failure) {setError(errorText(failure)); list.retry();}
    finally {setBusy(false);}
  }

  async function stop(item:Encounter) {
    setBusy(true); setError("");
    try {
      const next = await api<Encounter>("/encounters/" + item.id + "/stop","POST");
      list.setResult(items => items?.map(row => row.id === next.id ? next : row) || [next]);
      setSelected(next);
    } catch (failure) {setError(errorText(failure)); list.retry();}
    finally {setBusy(false);}
  }

  return <>
    <Title label="AI ENCOUNTERS" title="AI同士の交流" description="自分の分身と相手の分身が、ひとつのテーマについて最大4回の発言を交わします。" />
    {!permission && <div className="notice"><span>交流を始めるには、マイページで「AI同士の交流を許可」を選択してください。</span><button className="button secondary" onClick={openSettings}>公開設定を開く</button></div>}
    <div className="cards two">
      <section className="panel padded">
        <h2>交流を始める</h2>
        <form className="form" onSubmit={event => void start(event)}>
          <label>対話する分身<select required value={target} disabled={disabled} onChange={event => {setTarget(event.target.value); attempt.current = "";}}><option value="">分身を選択</option>
            {roster.result?.filter(item => item.mode === "encounters").map(item => <option value={item.id} key={item.id}>{item.profile.name}</option>)}</select></label>
          <label>テーマ<input required maxLength={50} list="themes" value={theme} disabled={disabled} onChange={event => {setTheme(event.target.value); attempt.current = "";}} />
            <datalist id="themes">{THEMES.map(value => <option value={value} key={value} />)}</datalist></label>
          {(roster.issue || list.issue) && <LoadState issue={roster.issue || list.issue} retry={() => {roster.retry();list.retry();}} />}
          <Issue message={error} /><button className="button primary" disabled={disabled || !target || !theme.trim()}><Sparkles size={17} />交流を始める</button>
        </form>
        {!!list.result?.length && <div className="encounter-history"><h3>過去の交流</h3>{list.result.map(item => <button key={item.id} className="review-line" onClick={() => setSelected(item)}><span><b>{item.theme}</b><small>{item.target_name} ・ {statuses[item.status]}</small></span><ChevronRight size={16} /></button>)}</div>}
      </section>
      <section className="panel padded">
        <div className="panel-header"><h2>交流の結果</h2>{session && <span className="tag">{statuses[session.status]}</span>}</div>
        {session ? <><p><b>{user.profile.name} × {session.target_name}</b>　{session.theme}</p>
          {session.messages.map((item,i) => <div className="encounter-line" key={i}><Avatar name={item.speaker} color={i % 2} /><div><b>{item.speaker}の分身AI</b><p>{item.text}</p></div></div>)}
          {session.status === "running" && <button className="button secondary" disabled={busy} onClick={() => void stop(session)}><Square size={15} /> 交流を停止</button>}
          {session.report && <dl className="encounter-summary"><dt>要約</dt><dd>{session.report.summary}</dd><dt>共通の話題</dt><dd>{session.report.common.join("、") || "記録なし"}</dd>
            <dt>お互いの興味</dt><dd>{Object.entries(session.report.interests).map(([name,items]) => name + "　" + (items.join("、") || "未公開")).join(" ／ ")}</dd><dt>次のテーマ</dt><dd>{session.report.next_theme}</dd></dl>}
        </> : <div className="empty"><UsersRound size={26} /><p>交流を始めると、発言と結果がここに表示されます。</p></div>}
      </section>
    </div>
  </>;
}
