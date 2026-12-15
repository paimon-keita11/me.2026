"use client";

import { useEffect, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { api, errorText } from "./data";
import { Issue, LoadState, Modal, useRemote } from "./ui";

type Job = {id:string; year:number; status:"ready"|"pending"|"failed"; provider:string; image:string|null};
type Catalog = {provider:string; enabled:boolean; templates:{id:string; name:string}[]};

function encodePhoto(file:File):Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const content = result.split(",")[1];
      if (content) resolve(content);
      else reject(new Error("写真を読み込めませんでした。"));
    };
    reader.onerror = () => reject(new Error("写真を読み込めませんでした。"));
    reader.readAsDataURL(file);
  });
}

export function AvatarStudio() {
  const catalog = useRemote<Catalog>("/avatars/templates");
  const jobs = useRemote<Job[]>("/avatars");
  const [template,setTemplate] = useState("");
  const [consent,setConsent] = useState(false);
  const [photo,setPhoto] = useState<File|null>(null);
  const [preview,setPreview] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [deleting,setDeleting] = useState<Job|null>(null);
  const pending = jobs.result?.find(job => job.status === "pending");
  const activeId = pending?.id;
  const saved = jobs.result?.find(job => job.status === "ready" && job.image);
  const mock = catalog.result?.provider === "mock";

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  useEffect(() => {
    if (!activeId) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const next = await api<Job>("/avatars/" + activeId, "GET", undefined, controller.signal);
        jobs.setResult(previous => previous?.map(job => job.id === next.id ? next : job) || []);
      } catch (failure) {
        if (!controller.signal.aborted) setError(errorText(failure));
      }
    }, 10_000);
    return () => {clearTimeout(timer); controller.abort();};
  }, [activeId, pending, jobs.setResult]);

  async function generate(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!photo || !consent || !template || busy) return;
    setBusy(true); setError("");
    try {
      const next = await api<Job>("/avatars", "POST", {photo:await encodePhoto(photo),template,consent});
      jobs.setResult(previous => [next, ...(previous || []).filter(job => job.id !== next.id)]);
      setPhoto(null); setPreview(""); setConsent(false);
      form.reset();
    } catch (failure) {setError(errorText(failure));}
    finally {setBusy(false);}
  }

  async function remove(job:Job) {
    setBusy(true); setError("");
    try {
      await api("/avatars/" + job.id, "DELETE");
      jobs.setResult(previous => previous?.filter(item => item.id !== job.id) || []);
      setDeleting(null);
    } catch (failure) {setError(errorText(failure));}
    finally {setBusy(false);}
  }

  return <section className="panel padded avatar-studio">
    <div className="panel-kicker"><span className="mini-icon"><ImagePlus size={20} /></span><h2>2026年の人物アバター</h2></div>
    {!catalog.result ? <LoadState issue={catalog.issue} retry={catalog.retry} /> :
      <form className="form" onSubmit={event => void generate(event)}>
        {mock && <p className="muted">デモモードでは、選んだ写真を外部に送信せずサンプル画像を表示します。</p>}
        <label>スタイル<select value={template} onChange={event => setTemplate(event.target.value)} required>
          <option value="">選択してください</option>
          {catalog.result.templates.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>写真（JPEGまたはPNG、2 MBまで）<input type="file" accept="image/jpeg,image/png" required onChange={event => {
          const file = event.currentTarget.files?.[0] || null;
          setError(""); setConsent(false); setPreview("");
          if (file && (file.size > 2 * 1024 * 1024 || !["image/jpeg","image/png"].includes(file.type))) {
            setPhoto(null); event.currentTarget.value = ""; setError("2 MB以下のJPEGまたはPNGを選んでください。"); return;
          }
          setPhoto(file);
        }} /></label>
        {preview && <img className="avatar-preview" src={preview} alt="アップロード前の写真プレビュー" />}
        <label className="checkbox"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} required />
          本人の写真を使用し、実画像生成時にPerfect Corpへ送信することに同意します
        </label>
        {!catalog.result.enabled && <p className="muted">実画像生成の許可枠が設定されていません。</p>}
        <button className="button primary" disabled={!catalog.result.enabled || !consent || !photo || !template || Boolean(pending) || busy}>
          <ImagePlus size={17} />{busy ? "処理中…" : "アバターを生成"}
        </button>
      </form>}
    {jobs.issue && <LoadState issue={jobs.issue} retry={jobs.retry} />}
    {pending && <div className="notice" role="status">アバターを生成中です。<button className="text-link" onClick={jobs.retry}>再確認</button></div>}
    {jobs.result?.[0]?.status === "failed" && <p className="muted">前回の生成を完了できませんでした。</p>}
    {saved?.image && <div className="avatar-result">
      <img className="avatar-preview" src={saved.image} alt="保存した2026年のアバター" />
      <div><b>2026年のアバター</b><p className="muted">{saved.provider === "mock" ? "デモ画像" : "Perfect Corpで生成"}</p>
      <button className="button secondary" onClick={() => {setError("");setDeleting(saved);}}><Trash2 size={16} />画像を削除</button></div>
    </div>}
    <Issue message={deleting ? "" : error} />
    {deleting && <Modal title="アバターを削除" close={() => {if (!busy) setDeleting(null);}}>
      <p>me.2026に保存した画像を削除しますか？</p><Issue message={error} />
      <div className="actions"><button className="button secondary" disabled={busy} onClick={() => setDeleting(null)}>キャンセル</button>
      <button className="button danger" disabled={busy} onClick={() => void remove(deleting)}>削除する</button></div>
    </Modal>}
  </section>;
}
