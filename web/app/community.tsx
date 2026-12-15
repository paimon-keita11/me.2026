"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, ExternalLink, Globe2, Shield, Sparkles } from "lucide-react";
import { api, errorText } from "./data";
import { Issue, LoadState, Modal, Title, useRemote } from "./ui";
import { Avatar } from "./visuals";

const FIELDS = {interests:"趣味・関心", values:"価値観", skills:"得意分野", looking_for:"探している仲間・スキル", goals:"将来の目標", experiences:"公開してよい活動・経験"};
const SITES = {github:"GitHub", x:"X", instagram:"Instagram", qiita:"Qiita", zenn:"Zenn", linkedin:"LinkedIn", website:"Webサイト"};
type Site = keyof typeof SITES;
type Social = {id:string; site:Site; url:string; public:boolean};
type Animal = {key:string; name:string; icon:string};
type Diagnosis = {stale?:boolean; animal:Animal; scores:Record<string,number>; summary:string; traits:string[]; provider:string};
type Draft = Record<keyof typeof FIELDS,string[]> & {display_name:string; bio:string; public:boolean; recommend:boolean; show_avatar:boolean; show_animal:boolean};
export type Snapshot = Draft & {id:string|null; year:number; diagnosis:Diagnosis|null};
type PublicView = Record<keyof typeof FIELDS,string[]> & {id:string; user_id:string; year:number; display_name:string; bio:string; animal:Animal|null; avatar:string|null; links:{site:Site;url:string}[]};
type Recommendation = PublicView & {reason:string; matches:Record<string,string[]>};
export type RecommendationResponse = {provider:string;items:Recommendation[]};
type Relationship = {id:string; action:"hide"|"block"; name?:string};

function splitTags(input:FormDataEntryValue|null) {
  return String(input || "").split(/[、,\n]/).map(value => value.trim()).filter(Boolean);
}

export function CommunityProfiles({year, setYear}: {year:number; setYear:(year:number)=>void}) {
  const years = useRemote<number[]>("/community/me");
  const snapshot = useRemote<Snapshot>("/community/me/" + year);
  const [compare,setCompare] = useState(false);
  return <>
    <Title label="YEARLY PROFILE" title="年度プロフィール" description="経験と価値観を整理して、今年の自分を知る。" />
    <div className="panel padded field-grid community-year">
      <label>対象年度<input type="number" min={2026} max={2100} defaultValue={year} list="saved-years"
        onBlur={event => {if (event.target.validity.valid && event.target.value) setYear(Number(event.target.value));}} /></label>
      <datalist id="saved-years">{years.result?.map(value => <option key={value} value={value}/>)}</datalist>
      {(years.result?.length || 0)>1 && <button className="button secondary" onClick={() => setCompare(true)}>別の年度と比較</button>}
    </div>
    {snapshot.result?.year === year ? <SnapshotForm key={year} snapshot={snapshot.result} onSave={value => {snapshot.setResult(value);years.retry();}}
      onDelete={() => {snapshot.retry(); years.retry();}} /> :
      <LoadState issue={snapshot.issue} retry={snapshot.retry} />}
    <SocialLinks />
    {compare && <YearComparison year={year} years={years.result || [2026]} close={() => setCompare(false)} />}
  </>;
}

function SnapshotForm({snapshot,onSave,onDelete}: {snapshot:Snapshot;onSave:(snapshot:Snapshot)=>void;onDelete:()=>void}) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [pending,setPending] = useState<Draft|null>(null);
  const [notice,setNotice] = useState("");
  const [diagnosing,setDiagnosing] = useState(false);
  const [deleting,setDeleting] = useState(false);
  return <div className="cards two community-cards">
    <section className="panel padded">
      <div className="panel-kicker"><span className="mini-icon"><Globe2 size={20}/></span><h2>{snapshot.year}年の分身プロフィール</h2></div>
      {notice && <p className="notice" role="status">{notice}</p>}
      <form className="form" onSubmit={event => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        const tags = Object.fromEntries(Object.keys(FIELDS).map(key => [key,splitTags(values.get(key))])) as Record<keyof typeof FIELDS,string[]>;
        setError("");
        setPending({...tags,display_name:String(values.get("display_name")),bio:String(values.get("bio")),
          public:values.has("public"),recommend:values.has("recommend"),show_avatar:values.has("show_avatar"),show_animal:values.has("show_animal")});
      }}>
        <label>表示名<input required name="display_name" maxLength={50} defaultValue={snapshot.display_name} /></label>
        <label>自己紹介<textarea name="bio" maxLength={700} rows={3} defaultValue={snapshot.bio} /></label>
        <p className="muted">複数の項目は読点かカンマで区切ります。公開時は入力した項目が表示されます。</p>
        {Object.entries(FIELDS).map(([key,label]) => <label key={key}>{label}<input name={key} defaultValue={snapshot[key as keyof typeof FIELDS].join("、")} /></label>)}
        <label className="checkbox"><input type="checkbox" name="public" defaultChecked={snapshot.public} />年度プロフィールを公開する</label>
        <label className="checkbox"><input type="checkbox" name="recommend" defaultChecked={snapshot.recommend} />仲間のレコメンドに参加する</label>
        <label className="checkbox"><input type="checkbox" name="show_avatar" defaultChecked={snapshot.show_avatar} />保存した人物アバターを公開する</label>
        <label className="checkbox"><input type="checkbox" name="show_animal" defaultChecked={snapshot.show_animal} />動物タイプを公開する</label>
        <button className="button primary">内容を確認</button>
        {snapshot.id && snapshot.public && <Link className="text-link" href={"/community/" + snapshot.id}>公開プロフィールを見る <ArrowUpRight size={16} /></Link>}
      </form>
      {snapshot.id && <button className="button danger" onClick={() => {setError(""); setDeleting(true);}}>この年度プロフィールを削除</button>}
    </section>
    <section className="panel padded">
      <div className="panel-kicker"><span className="mini-icon"><Sparkles size={20}/></span><h2>性格傾向と相棒動物</h2></div>
      {snapshot.diagnosis?.stale ? <p role="status">プロフィールを更新しました。最新の内容で診断し直せます。</p> :
        snapshot.diagnosis ? <DiagnosisView value={snapshot.diagnosis} /> : <p className="muted">16問の自己評価から傾向を計算します。</p>}
      <button className="button secondary" disabled={!snapshot.id} onClick={() => setDiagnosing(true)}>{snapshot.diagnosis ? "もう一度回答する" : "質問に答える"}</button>
      {!snapshot.id && <p className="muted">先に年度プロフィールを保存してください。</p>}
    </section>
    {pending && <Modal title="年度プロフィールの確認" close={() => {if (!busy) setPending(null);}}>
      <h3>{pending.display_name}</h3><p>{pending.bio}</p>
      <dl>{(Object.keys(FIELDS) as (keyof typeof FIELDS)[]).filter(key => pending[key].length).map(key =>
        <div key={key}><dt>{FIELDS[key]}</dt><dd>{pending[key].join("、")}</dd></div>)}</dl>
      <p>{pending.public ? "プロフィールを公開します。" : "プロフィールは非公開です。"} {pending.recommend ? "レコメンド参加を有効にします。" : "レコメンドには参加しません。"}</p>
      <Issue message={error} />
      <button className="button primary" disabled={busy} onClick={async () => {
        setBusy(true);setError("");
        try {onSave(await api<Snapshot>("/community/me/" + snapshot.year,"PUT",pending));setPending(null);setNotice("年度プロフィールを保存しました。");}
        catch (failure) {setError(errorText(failure));}
        finally {setBusy(false);}
      }}>保存する</button>
    </Modal>}
    {deleting && <Modal title="年度プロフィールを削除" close={() => {if (!busy) setDeleting(false);}}>
      <p>{snapshot.year}年の年度プロフィールと診断結果を削除し、公開を終了します。アバターやSNSリンクは各設定画面で管理できます。</p>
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
    {diagnosing && <DiagnosisForm year={snapshot.year} close={()=>setDiagnosing(false)}
      onSave={diagnosis=>{onSave({...snapshot,diagnosis});setDiagnosing(false);}} />}
  </div>;
}

function DiagnosisView({value}: {value:Diagnosis}) {
  return <div className="community-diagnosis">
    <h3><span aria-hidden="true">{value.animal.icon}</span> {value.animal.name}タイプ</h3>
    <p>{value.summary}</p>
    <p className="muted">{value.provider === "adaption" ? "Adaptionによる傾向の要約" : "回答をもとにしたルールベースの結果"} · エンターテインメント</p>
    {Object.entries(value.scores).map(([key,score]) => <div className="emotion-row community-score" key={key}>
      <label>{key}</label><progress value={score} max={100} aria-label={key} /><b>{score}</b>
    </div>)}
  </div>;
}

function DiagnosisForm({year, close, onSave}: {year:number;close:()=>void;onSave:(diagnosis:Diagnosis)=>void}) {
  const remote = useRemote<{questions:string[];provider:string}>("/community/diagnosis/questions");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  return <Modal title="性格傾向の質問" close={() => {if (!busy) close();}}>
    {remote.result ? <form className="form" onSubmit={async event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const answers = remote.result!.questions.map((_,index)=>Number(form.get(String(index))));
      setError("");setBusy(true);
      try {onSave(await api<Diagnosis>("/community/me/"+year+"/diagnosis","POST",{answers,consent_ai:form.has("consent_ai")}));}
      catch (failure) {setError(errorText(failure));}
      finally {setBusy(false);}
    }}>
      {remote.result.questions.map((question,index) => <label key={question}>{question}<select name={String(index)} required defaultValue="">
        <option value="">選択してください</option>{["当てはまらない","あまり当てはまらない","どちらでもない","やや当てはまる","当てはまる"].map((label,option)=>
          <option key={label} value={option+1}>{label}</option>)}
      </select></label>)}
      {remote.result.provider === "adaption" && <label className="checkbox"><input type="checkbox" name="consent_ai" required />分析のためにプロフィールとスコアをAdaptionへ送信することに同意します</label>}
      <Issue message={error} /><button className="button primary" disabled={busy}>{busy ? "分析しています…" : "相棒動物を診断する"}</button>
    </form> : <LoadState issue={remote.issue} retry={remote.retry} />}
  </Modal>;
}

function YearComparison({year, years, close}: {year:number; years:number[];close:()=>void}) {
  const [other,setOther] = useState(years.find(value=>value!==year) || years[0]);
  const current = useRemote<Snapshot>("/community/me/"+year);
  const earlier = useRemote<Snapshot>("/community/me/"+other);
  return <Modal title="年度を比較" close={close}>
    <label>比較する年度<select value={other} onChange={event=>setOther(Number(event.target.value))}>
      {years.filter(value=>value!==year).map(value=><option key={value}>{value}</option>)}
    </select></label>
    <div className="field-grid community-cards">{[current,earlier].map((result,index) => result.result && result.result.year === (index === 0 ? year : other) ? <div key={index}>
      <h3>{result.result.year}年</h3><dl><dt>相棒動物</dt><dd>{result.result.diagnosis?.stale ? "再診断待ち" : result.result.diagnosis?.animal.name || "未診断"}</dd>
      <dt>趣味・関心</dt><dd>{result.result.interests.join("、") || "未記録"}</dd>
      <dt>価値観</dt><dd>{result.result.values.join("、") || "未記録"}</dd>
      <dt>将来の目標</dt><dd>{result.result.goals.join("、") || "未記録"}</dd></dl>
    </div> : <LoadState key={index} issue={result.issue} retry={result.retry} />)}</div>
  </Modal>;
}

function SocialLinks() {
  const links = useRemote<Social[]>("/community/social");
  const [edit,setEdit] = useState<Social|null|undefined>(undefined);
  const [remove,setRemove] = useState<Social|null>(null);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);

  return <section className="panel padded community-cards">
    <div className="panel-header"><h2>SNSリンク</h2><button className="button secondary" onClick={()=>{setEdit(null);setError("");}}>リンクを登録</button></div>
    {!links.result ? <LoadState issue={links.issue} retry={links.retry} /> :
      links.result.length ? links.result.map(link=><div className="community-link" key={link.id}>
        <a href={link.url} target="_blank" rel="noopener noreferrer">{SITES[link.site]} <ExternalLink size={15}/></a>
        <span className="tag">{link.public ? "公開" : "非公開"}</span>
        <button className="text-link" onClick={()=>{setEdit(link);setError("");}}>編集</button>
        <button className="text-link" onClick={()=>{setRemove(link);setError("");}}>削除</button>
      </div>) : <p className="muted">リンクはまだ登録されていません。</p>}
    {edit!==undefined && <Modal title={edit ? "SNSリンクを編集" : "SNSリンクを登録"} close={()=>{if(!busy)setEdit(undefined);}}>
      <form className="form" onSubmit={async event=>{
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setError("");setBusy(true);
        try {
          await api("/community/social"+(edit ? "/"+edit.id : ""),edit ? "PUT":"POST",{site:data.get("site"),url:data.get("url"),public:data.has("public")});
          links.retry();setEdit(undefined);
        } catch (failure) {setError(errorText(failure));}
        finally {setBusy(false);}
      }}>
        <label>SNSの種類<select name="site" defaultValue={edit?.site || "github"}>{Object.entries(SITES).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
        <label>プロフィールURL<input type="url" name="url" maxLength={500} required defaultValue={edit?.url} /></label>
        <label className="checkbox"><input type="checkbox" name="public" defaultChecked={edit?.public} />公開プロフィールにこのリンクを表示する</label>
        <Issue message={error} /><button className="button primary" disabled={busy}>保存する</button>
      </form>
    </Modal>}
    {remove && <Modal title="SNSリンクを削除" close={()=>{if(!busy)setRemove(null);}}>
      <p>{SITES[remove.site]}のリンクを削除しますか？</p><Issue message={error}/>
      <button className="button danger" disabled={busy} onClick={async()=>{
        setBusy(true);setError("");
        try {await api("/community/social/"+remove.id,"DELETE");links.retry();setRemove(null);}
        catch(failure){setError(errorText(failure));}
        finally{setBusy(false);}
      }}>削除する</button>
    </Modal>}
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
        {item.animal && <p>{item.animal.icon} {item.animal.name}タイプ</p>}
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
        <div className="panel-kicker"><Avatar name={view.display_name} image={view.avatar || undefined} />
          {view.animal && <span>{view.animal.icon} {view.animal.name}タイプ</span>}</div>
        <p>{view.bio}</p>
        <dl>{(Object.keys(FIELDS) as (keyof typeof FIELDS)[]).filter(key=>view[key].length).map(key=><div key={key}><dt>{FIELDS[key]}</dt><dd>{view[key].join("、")}</dd></div>)}</dl>
        <div className="actions community-links">{view.links.map((link,index)=><a key={index} className="button secondary" href={link.url} target="_blank" rel="noopener noreferrer">{SITES[link.site]} <ExternalLink size={15}/></a>)}</div>
      </section>
    </>}
  </main>;
}
