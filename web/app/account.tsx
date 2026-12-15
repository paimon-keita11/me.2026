"use client";

import { useState } from "react";
import { Check, Eye, LogOut, Shield, Trash2 } from "lucide-react";
import { api, errorText, Memory, PUBLIC_FIELDS, Publication, User } from "./data";
import { Issue, Modal, Title } from "./ui";
import { Avatar } from "./visuals";
import { AvatarStudio } from "./avatar-studio";

const visibility = {private:"非公開", chat:"他のユーザーとのトークを許可", encounters:"トークとAI同士の交流を許可"};

export function Account({user,memories,update,signedOut,avatarYear}: {user:User; avatarYear:number; memories:Memory[];update:(user:User)=>void;signedOut:()=>void}) {
  const [publication,setPublication] = useState<Publication>(user.publication);
  const [preview,setPreview] = useState(false);
  const [deleting,setDeleting] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [message,setMessage] = useState("");
  const eligible = memories.filter(item => item.public);
  const displayMemory = eligible.filter(item => publication.memory_ids.includes(item.id));
  async function request(action:()=>Promise<void>) {
    setBusy(true); setError(""); setMessage("");
    try {await action();}
    catch (failure) {setError(errorText(failure));}
    finally {setBusy(false);}
  }

  return <>
    <Title label="SETTINGS" title="マイページ" description="プロフィールと、分身を公開する範囲を設定できます。" />
    <Issue message={!preview && !deleting ? error : ""} />{message && <p role="status" className="notice">{message}</p>}
    <div className="cards two">
      <section className="panel padded"><div className="panel-kicker"><Avatar name={user.profile.name} image={user.profile.avatar} /><h2>プロフィール</h2></div>
        <form className="form" onSubmit={event => {
          event.preventDefault();
          const data = Object.fromEntries(new FormData(event.currentTarget));
          const hobbies = String(data.hobbies || "").split(/[,、]/).map(item => item.trim()).filter(Boolean);
          void request(async () => {update(await api<User>("/users/me","PUT",{...data,hobbies}));setMessage("プロフィールを保存しました。");});
        }}>
          <label>ニックネーム<input name="name" defaultValue={user.profile.name} required maxLength={50} /></label>
          <div className="field-grid"><label>年代・生年月日<input name="age" defaultValue={user.profile.age} maxLength={80} /></label>
            <label>職業<input name="occupation" defaultValue={user.profile.occupation} maxLength={80} /></label></div>
          <label>趣味（読点で区切る）<input name="hobbies" defaultValue={user.profile.hobbies.join("、")} /></label>
          <label>自己紹介<textarea name="bio" rows={3} defaultValue={user.profile.bio} maxLength={700} /></label>
          <label>プロフィール画像のHTTPS URL<input type="url" name="avatar" defaultValue={user.profile.avatar} maxLength={600} /></label>
          <button className="button primary" disabled={busy}><Check size={17} /> 保存する</button>
        </form>
      </section>
      <section className="panel padded"><div className="panel-kicker"><span className="mini-icon"><Shield size={19} /></span><h2>分身AIの公開設定</h2></div>
        <div className="form">
          <label>公開範囲<select value={publication.mode} onChange={event => setPublication({...publication,mode:event.target.value as Publication["mode"]})}>
            {Object.entries(visibility).map(([key,label]) => <option value={key} key={key}>{label}</option>)}</select></label>
          {publication.mode !== "private" && <><fieldset><legend>公開するプロフィール情報</legend><p className="muted">ニックネームは公開プロフィールに表示されます。</p>
          {(Object.entries(PUBLIC_FIELDS) as [keyof typeof PUBLIC_FIELDS,string][]).map(([key,label]) => <label className="checkbox" key={key}>
            <input type="checkbox" checked={publication.fields.includes(key)} onChange={event => setPublication({...publication,fields:event.target.checked ? [...publication.fields,key] : publication.fields.filter(item => item !== key)})} />{label}
          </label>)}</fieldset>
          <fieldset><legend>公開する思い出</legend>{eligible.length ? eligible.map(item => <label className="checkbox" key={item.id}>
            <input type="checkbox" checked={publication.memory_ids.includes(item.id)} onChange={event => setPublication({...publication,memory_ids:event.target.checked ? [...publication.memory_ids,item.id] : publication.memory_ids.filter(id => id !== item.id)})} />{item.title}
          </label>) : <p className="muted">思い出を編集し、公開用として選択できるようにしてください。</p>}</fieldset></>}
          {!user.persona && <p className="muted">分身AI作成後に公開できます。</p>}
          <button className="button secondary" disabled={busy || (!user.persona && publication.mode !== "private")} onClick={() => {setError("");setPreview(true);}}><Eye size={17} /> プレビューして確認</button>
        </div>
      </section>
      <AvatarStudio initialYear={avatarYear} />
      <section className="panel padded account-actions"><h2>アカウント</h2><div className="actions wrap">
        <button className="button secondary" disabled={busy} onClick={() => void request(async () => {await api("/auth/logout","POST");signedOut();})}><LogOut size={17} /> ログアウト</button>
        <button className="button danger" disabled={busy} onClick={() => {setError("");setDeleting(true);}}><Trash2 size={17} /> アカウントを削除</button>
      </div></section>
    </div>
    {preview && <Modal title="公開プロフィールのプレビュー" close={() => {if (!busy) setPreview(false);}}>
      <p><span className="tag">{visibility[publication.mode]}</span></p>
      {publication.mode === "private" ? <p>分身は探索画面に表示されません。</p> : <>
        <div className="panel-kicker"><Avatar name={user.profile.name} image={publication.fields.includes("avatar") ? user.profile.avatar : undefined} /><h3>{user.profile.name}</h3></div>
        <dl>{publication.fields.filter(field => field !== "avatar").map(field => <div key={field}><dt>{PUBLIC_FIELDS[field]}</dt><dd>{field === "challenge" || field === "goal" ? user.persona?.[field] || "未記録" : field === "style" ? [user.persona?.pronoun,user.persona?.tone].filter(Boolean).join("、") : field === "hobbies" ? user.profile.hobbies.join("、") : user.profile[field]}</dd></div>)}</dl>
        {displayMemory.map(item => <details className="public-memory" key={item.id}><summary>{item.title}</summary><p>{item.body}</p></details>)}
      </>}
      <Issue message={error} /><button className="button primary" disabled={busy} onClick={() => void request(async () => {
        const next = await api<User>("/personas/publication","PUT", {...publication, memory_ids:displayMemory.map(item => item.id)});
        update(next);setPublication(next.publication);setPreview(false);setMessage("公開設定を保存しました。");
      })}><Check size={17} /> この内容で保存する</button>
    </Modal>}
    {deleting && <Modal title="アカウントを削除" close={() => {if (!busy) setDeleting(false);}}><p>アカウントと関連する思い出、会話、分身AIを削除しますか？この操作は元に戻せません。</p><Issue message={error} />
      <div className="actions"><button className="button secondary" disabled={busy} onClick={() => setDeleting(false)}>キャンセル</button><button className="button danger" disabled={busy} onClick={() => void request(async () => {await api("/users/me","DELETE");signedOut();})}>アカウントを削除する</button></div>
    </Modal>}
  </>;
}
