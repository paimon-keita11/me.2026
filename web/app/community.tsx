"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, ExternalLink, Globe2, Shield } from "lucide-react";
import { api, errorText } from "./data";
import { Issue, LoadState, Modal, Title, useRemote } from "./ui";
import { Avatar } from "./visuals";

const FIELDS = {interests:"趣味・関心", values:"価値観", skills:"得意分野", looking_for:"希望するつながり", goals:"将来の目標", experiences:"活動・経験"};
const {looking_for: _legacy, ...PROFILE_FIELDS} = FIELDS;
const VOICE_FIELDS = {personality:["性格",300], pronoun:["一人称",30], tone:["話し方",160]} as const;
type VoiceField = keyof typeof VOICE_FIELDS;
const voiceFields = Object.keys(VOICE_FIELDS) as VoiceField[];
const SITES = {github:"GitHub", x:"X", instagram:"Instagram", qiita:"Qiita", zenn:"Zenn", linkedin:"LinkedIn", website:"Webサイト"};
type Site = keyof typeof SITES;
type Draft = Record<VoiceField,string> & Record<keyof typeof FIELDS,string[]> & {display_name:string; bio:string; public:boolean; recommend:boolean; show_avatar:boolean};
export type Snapshot = Draft & {id:string|null; year:number};
type PublicView = Record<keyof typeof FIELDS,string[]> & {id:string; user_id:string; year:number; display_name:string; bio:string; avatar:string|null; links:{site:Site;url:string}[]};
type Recommendation = PublicView & {reason:string; matches:Record<string,string[]>};
export type RecommendationResponse = {provider:string;items:Recommendation[]};
type Relationship = {id:string; action:"hide"|"block"; name?:string};

function splitTags(input:FormDataEntryValue|null) {
  return String(input || "").split(/[、,\n]/).map(value => value.trim()).filter(Boolean);
}

export function CommunityProfiles({year, setYear, openInterview}: {year:number; setYear:(year:number)=>void; openInterview:()=>void}) {
  const years = useRemote<number[]>("/community/me");
  const snapshot = useRemote<Snapshot>("/community/me/" + year);
  const [compare,setCompare] = useState(false);
  return <>
    <Title label="YEARLY PROFILE" title="年度プロフィール" description="その年の経験や話し方を記録すると、年度を選んで自分と話せます。" />
    <div className="panel padded field-grid community-year">
      <label>対象年度<input type="number" min={1900} max={2100} defaultValue={year} list="saved-years"
        onBlur={event => {if (event.target.validity.valid && event.target.value) setYear(Number(event.target.value));}} /></label>
      <datalist id="saved-years">{years.result?.map(value => <option key={value} value={value}/>)}</datalist>
      {(years.result?.length || 0)>1 && <button className="button secondary" onClick={() => setCompare(true)}>別の年度と比較</button>}
    </div>
    {snapshot.result?.year === year ? <SnapshotForm key={year} snapshot={snapshot.result} onSave={value => {snapshot.setResult(value);years.retry();}}
      onDelete={() => {snapshot.retry(); years.retry();}} /> :
      <LoadState issue={snapshot.issue} retry={snapshot.retry} />}
    {year === 2026 && <button className="text-link" onClick={openInterview}>2026年のインタビューを開く</button>}
    {compare && <YearComparison year={year} years={years.result || [2026]} close={() => setCompare(false)} />}
  </>;
}

function SnapshotForm({snapshot,onSave,onDelete}: {snapshot:Snapshot;onSave:(snapshot:Snapshot)=>void;onDelete:()=>void}) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [pending,setPending] = useState<Draft|null>(null);
  const [notice,setNotice] = useState("");
  const [deleting,setDeleting] = useState(false);
  return <div className="community-cards">
    <section className="panel padded">
      <div className="panel-kicker"><span className="mini-icon"><Globe2 size={20}/></span><h2>{snapshot.year}年の分身プロフィール</h2></div>
      {notice && <p className="notice" role="status">{notice}</p>}
      <form className="form" onSubmit={event => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        const tags = Object.fromEntries(Object.keys(PROFILE_FIELDS).map(key => [key,splitTags(values.get(key))])) as Record<keyof typeof PROFILE_FIELDS,string[]>;
        setError("");
        setPending({...tags,looking_for:snapshot.looking_for,public:snapshot.public,recommend:snapshot.recommend,
          show_avatar:snapshot.show_avatar,display_name:String(values.get("display_name")),bio:String(values.get("bio")),
          personality:String(values.get("personality") || ""),pronoun:String(values.get("pronoun") || ""),
          tone:String(values.get("tone") || "")});
      }}>
        <label>表示名<input required name="display_name" maxLength={50} defaultValue={snapshot.display_name} /></label>
        <label>自己紹介<textarea name="bio" maxLength={700} rows={3} defaultValue={snapshot.bio} /></label>
        <p className="muted">複数の項目は読点かカンマで区切ります。</p>
        {Object.entries(PROFILE_FIELDS).map(([key,label]) => <label key={key}>{label}<input name={key} defaultValue={snapshot[key as keyof typeof FIELDS].join("、")} /></label>)}
        {voiceFields.map(key => <label key={key}>{VOICE_FIELDS[key][0]}<input name={key} maxLength={VOICE_FIELDS[key][1]} defaultValue={snapshot[key]} /></label>)}
        <button className="button primary">内容を確認</button>
      </form>
      {snapshot.id && <button className="button danger" onClick={() => {setError(""); setDeleting(true);}}>この年度プロフィールを削除</button>}
    </section>
    {pending && <Modal title="年度プロフィールの確認" close={() => {if (!busy) setPending(null);}}>
      <h3>{pending.display_name}</h3><p>{pending.bio}</p>
      <dl>{(Object.keys(PROFILE_FIELDS) as (keyof typeof PROFILE_FIELDS)[]).filter(key => pending[key].length).map(key =>
        <div key={key}><dt>{FIELDS[key]}</dt><dd>{pending[key].join("、")}</dd></div>)}</dl>
      <dl>{voiceFields.filter(key => pending[key]).map(key => <div key={key}><dt>{VOICE_FIELDS[key][0]}</dt><dd>{pending[key]}</dd></div>)}</dl>
      <Issue message={error} />
      <button className="button primary" disabled={busy} onClick={async () => {
        setBusy(true);setError("");
        try {onSave(await api<Snapshot>("/community/me/" + snapshot.year,"PUT",pending));setPending(null);setNotice("年度プロフィールを保存しました。");}
        catch (failure) {setError(errorText(failure));}
        finally {setBusy(false);}
      }}>保存する</button>
    </Modal>}
    {deleting && <Modal title="年度プロフィールを削除" close={() => {if (!busy) setDeleting(false);}}>
      <p>{snapshot.year}年の年度プロフィールを削除します。</p>
      <Issue message={error} />
      <button className="button danger" disabled={busy} onClick={async () => {
        setBusy(true); setError("");
        try {
          await api("/community/me/" + snapshot.year,"DELETE");
          setDeleting(false); onDelete();
        } catch (failure) {setError(errorText(failure));}
        finally {setBusy(false);}
      }}>削除する</button>
    </Modal>}
  </div>;
}

function YearComparison({year, years, close}: {year:number; years:number[];close:()=>void}) {
  const [other,setOther] = useState(years.find(value=>value!==year) || years[0]);
  const current = useRemote<Snapshot>("/community/me/"+year);
  const comparison = useRemote<Snapshot>("/community/me/"+other);
  const selected = current.result?.year === year ? current.result : null;
  const compared = comparison.result?.year === other ? comparison.result : null;
  const [older, newer] = year < other ? [selected, compared] : [compared, selected];
  return <Modal title="年度を比較" close={close}>
    <label>比較する年度<select value={other} onChange={event=>setOther(Number(event.target.value))}>
      {years.filter(value=>value!==year).map(value=><option key={value}>{value}</option>)}
    </select></label>
    <div className="field-grid community-cards">
      {selected ? <YearSummary snapshot={selected} /> : <LoadState issue={current.issue} retry={current.retry} />}
      {compared ? <YearSummary snapshot={compared} /> : <LoadState issue={comparison.issue} retry={comparison.retry} />}
    </div>
    {older?.id && newer?.id && <YearChanges older={older} newer={newer} />}
  </Modal>;
}

function YearSummary({snapshot}: {snapshot:Snapshot}) {
  return <section>
    <h3>{snapshot.year}年</h3>
    {snapshot.id ? <dl>{Object.entries(PROFILE_FIELDS).map(([key,label]) => <div key={key}>
      <dt>{label}</dt><dd>{snapshot[key as keyof typeof FIELDS].join("、") || "未記録"}</dd>
    </div>)}</dl> : <p className="muted">年度プロフィール未保存</p>}
  </section>;
}

function YearChanges({older, newer}: {older:Snapshot; newer:Snapshot}) {
  const changes = (Object.keys(PROFILE_FIELDS) as (keyof typeof PROFILE_FIELDS)[]).flatMap(field => {
    const added = [...new Set(newer[field])].filter(tag => !older[field].includes(tag));
    const removed = [...new Set(older[field])].filter(tag => !newer[field].includes(tag));
    return added.length || removed.length ? [{field, added, removed}] : [];
  });
  return <section className="community-cards">
    <h3>{older.year}年から{newer.year}年への変化</h3>
    {changes.length ? <dl>{changes.map(({field,added,removed}) => <div key={field}>
      <dt>{FIELDS[field]}</dt>
      {!!added.length && <dd>追加 · {added.join("、")}</dd>}
      {!!removed.length && <dd>記録から外れた項目 · {removed.join("、")}</dd>}
    </div>)}</dl> : <p className="muted">登録項目に変化はありません。</p>}
  </section>;
}

export function CommunityRecommendations({configure}: {configure:()=>void}) {
  const remote = useRemote<RecommendationResponse>("/community/recommendations");
  const relationships = useRemote<Relationship[]>("/community/relationships");
  const [pending,setPending] = useState<{id:string; action:"hide"|"block"; name:string}|null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [reasonBusy,setReasonBusy] = useState("");
  async function relationship(id:string,action:"hide"|"block"|"clear") {
    setBusy(true);setError("");
    try {await api("/community/relationships/"+id,"PUT",{action});setPending(null);remote.retry();relationships.retry();}
    catch(failure) {setError(errorText(failure));}
    finally {setBusy(false);}
  }
  return <>
    <Title label="MEET YOUR PEOPLE" title="あなたと気が合うかもしれない人" description="公開された価値観や関心をもとに、趣味や活動の仲間を見つける。" />
    {!pending && <Issue message={error}/>}
    {!remote.result ? <>
      <LoadState issue={remote.issue} retry={remote.retry} />
      {remote.issue && <button className="button primary" onClick={configure}>公開・参加設定を開く</button>}
    </> : !remote.result.items.length ? <p className="panel empty">現時点で共通点のある公開プロフィールが見つかりません。</p> :
      <div className="cards three">{remote.result.items.map(item=><article className="panel padded person-card" key={item.id}>
        <Avatar image={item.avatar || undefined} name={item.display_name} />
        <h2>{item.display_name}</h2>
        <p>{item.reason}</p>
        <div className="tags">{Object.entries(item.matches).flatMap(([key,tags])=>tags.slice(0,3).map(tag=><span className="tag" key={key+":"+tag}>{tag}</span>))}</div>
        <Link className="text-link" href={"/community/"+item.id}>公開プロフィール <ArrowUpRight size={15}/></Link>
        {remote.result?.provider === "adaption" && <button className="text-link" disabled={!!reasonBusy} onClick={async()=>{
          setReasonBusy(item.id);setError("");
          try {
            const result=await api<{reason:string}>("/community/recommendations/"+item.id+"/reason","POST");
            remote.setResult(previous=>previous ? {...previous,items:previous.items.map(row=>row.id===item.id ? {...row,reason:result.reason}:row)} : null);
          } catch(failure){setError(errorText(failure));}
          finally{setReasonBusy("");}
        }}>{reasonBusy===item.id ? "確認中…" : "AIで推薦理由を調整"}</button>}
        <div className="actions community-links">
          {item.links.map((link,index)=><a className="text-link" href={link.url} target="_blank" rel="noopener noreferrer" key={index}>{SITES[link.site]} <ExternalLink size={14}/></a>)}
        </div>
        <div className="actions"><button className="text-link" onClick={()=>setPending({id:item.user_id,name:item.display_name,action:"hide"})}>非表示</button>
          <button className="text-link" onClick={()=>setPending({id:item.user_id,name:item.display_name,action:"block"})}>ブロック</button></div>
      </article>)}</div>}
    {!!relationships.result?.length && <section className="panel padded community-cards"><h2>非表示・ブロック</h2>
      {relationships.result.map(item=><div className="community-link" key={item.id}><Shield size={16}/><span>{item.name || "プロフィール"}</span>
        <span className="tag">{item.action==="hide"?"非表示":"ブロック"}</span><button className="text-link" disabled={busy} onClick={()=>void relationship(item.id,"clear")}>解除</button></div>)}
    </section>}
    {pending && <Modal title={pending.action==="block"?"ブロックの確認":"非表示の確認"} close={()=>{if(!busy)setPending(null);}}>
      <p>{pending.name}さんを{pending.action==="block"?"ブロック":"非表示に"}しますか？</p>
      <Issue message={error}/><button className="button primary" disabled={busy} onClick={()=>void relationship(pending.id,pending.action)}>確定する</button>
    </Modal>}
  </>;
}

export function CommunityPublic({id}: {id:string}) {
  const remote = useRemote<PublicView>("/community/profiles/"+encodeURIComponent(id));
  const view = remote.result;
  return <main className="welcome community-public">
    <Link className="text-link" href="/">me.2026へ戻る</Link>
    {!view ? <LoadState issue={remote.issue} retry={remote.retry} /> : <>
      <Title label="PUBLIC PROFILE" title={view.display_name} description={view.year+"年の公開プロフィール"} />
      <section className="panel padded">
        <div className="panel-kicker"><Avatar name={view.display_name} image={view.avatar || undefined} /></div>
        <p>{view.bio}</p>
        <dl>{(Object.keys(PROFILE_FIELDS) as (keyof typeof PROFILE_FIELDS)[]).filter(key=>view[key].length).map(key=><div key={key}><dt>{FIELDS[key]}</dt><dd>{view[key].join("、")}</dd></div>)}</dl>
        <div className="actions community-links">{view.links.map((link,index)=><a key={index} className="button secondary" href={link.url} target="_blank" rel="noopener noreferrer">{SITES[link.site]} <ExternalLink size={15}/></a>)}</div>
      </section>
    </>}
  </main>;
}
