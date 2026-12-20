"use client";

import { useState } from "react";
import { Check, LogOut, Trash2 } from "lucide-react";
import { api, errorText, User } from "./data";
import { Issue, Modal, Title } from "./ui";
import { Avatar } from "./visuals";
import { AvatarStudio } from "./avatar-studio";

export function Account({user,update,signedOut,avatarYear}: {user:User; avatarYear:number; update:(user:User)=>void;signedOut:()=>void}) {
  const [deleting,setDeleting] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [message,setMessage] = useState("");
  async function request(action:()=>Promise<void>) {
    setBusy(true); setError(""); setMessage("");
    try {await action();}
    catch (failure) {setError(errorText(failure));}
    finally {setBusy(false);}
  }

  return <>
    <Title label="SETTINGS" title="マイページ" description="アカウントのプロフィールとアバターを管理できます。" />
    <Issue message={!deleting ? error : ""} />{message && <p role="status" className="notice">{message}</p>}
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
      <AvatarStudio initialYear={avatarYear} />
      <section className="panel padded account-actions"><h2>アカウント</h2><div className="actions wrap">
        <button className="button secondary" disabled={busy} onClick={() => void request(async () => {await api("/auth/logout","POST");signedOut();})}><LogOut size={17} /> ログアウト</button>
        <button className="button danger" disabled={busy} onClick={() => {setError("");setDeleting(true);}}><Trash2 size={17} /> アカウントを削除</button>
      </div></section>
    </div>
    {deleting && <Modal title="アカウントを削除" close={() => {if (!busy) setDeleting(false);}}><p>アカウントと関連する思い出、会話、分身AIを削除しますか？この操作は元に戻せません。</p><Issue message={error} />
      <div className="actions"><button className="button secondary" disabled={busy} onClick={() => setDeleting(false)}>キャンセル</button><button className="button danger" disabled={busy} onClick={() => void request(async () => {await api("/users/me","DELETE");signedOut();})}>アカウントを削除する</button></div>
    </Modal>}
  </>;
}
