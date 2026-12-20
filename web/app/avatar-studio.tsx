"use client";

import { useEffect, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { api, errorText } from "./data";
import { Issue, LoadState, Modal, useRemote } from "./ui";

export type AvatarJob = {id:string; year:number; status:"ready"|"pending"|"failed"; provider:string; image:string|null};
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

export function AvatarStudio({initialYear}: {initialYear:number}) {
  const [year, setYear] = useState(Math.max(2026,initialYear));
  const profileYears = useRemote<number[]>("/community/me");
  const imageYears = useRemote<number[]>("/avatars/years");
  const years = [...(profileYears.result || [2026]), ...(imageYears.result || [])].filter(value => value >= 2026);
  return <AvatarYear key={year} year={year} years={years} setYear={setYear} />;
}

function AvatarYear({year, years, setYear}: {year:number; years:number[]; setYear:(year:number)=>void}) {
  const catalog = useRemote<Catalog>("/avatars/templates");
  const jobs = useRemote<AvatarJob[]>("/avatars?year=" + year);
  const [template,setTemplate] = useState("");
  const [consent,setConsent] = useState(false);
  const [photo,setPhoto] = useState<File|null>(null);
  const [preview,setPreview] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [deleting,setDeleting] = useState<AvatarJob|null>(null);
  const [regenerationKey,setRegenerationKey] = useState<string|null>(null);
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
        const next = await api<AvatarJob>("/avatars/" + activeId, "GET", undefined, controller.signal);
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
      const next = await api<AvatarJob>("/avatars", "POST", {photo:await encodePhoto(photo),template,consent,year,regeneration_key:regenerationKey});
      jobs.setResult(previous => [next, ...(previous || []).filter(job => job.id !== next.id)]);
      setPhoto(null); setPreview(""); setConsent(false); setRegenerationKey(null);
      form.reset();
      if (!mock) catalog.retry();
    } catch (failure) {setError(errorText(failure));}
    finally {setBusy(false);}
  }

  async function remove(job:AvatarJob) {
    setBusy(true); setError("");
    try {
      await api("/avatars/" + job.id, "DELETE");
      jobs.setResult(previous => previous?.filter(item => item.id !== job.id) || []);
      setDeleting(null);
    } catch (failure) {setError(errorText(failure));}
    finally {setBusy(false);}
  }

  if (catalog.result?.provider === "disabled" && !jobs.result?.length) return null;

  return <section className="panel padded avatar-studio">
    <div className="panel-kicker"><span className="mini-icon"><ImagePlus size={20} /></span><h2>{year}年の人物アバター</h2></div>
    <label className="avatar-year">アバターの対象年度<select value={year} disabled={busy} onChange={event => setYear(Number(event.target.value))}>
      {[...new Set([...years,year])].sort().map(value => <option key={value} value={value}>{value}年</option>)}
    </select></label>
    {!catalog.result ? <LoadState issue={catalog.issue} retry={catalog.retry} /> :
      !catalog.result.enabled ? <p className="muted">新しいアバターの生成枠は現在ありません。</p> :
      <form className="form" onSubmit={event => void generate(event)}>
        {mock && <p className="muted">デモモードでは、選んだ写真を外部に送信せずサンプル画像を表示します。</p>}
        <label>スタイル<select value={template} onChange={event => {setTemplate(event.target.value); setRegenerationKey(null);}} required>
          <option value="">選択してください</option>
          {catalog.result.templates.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>写真（JPEGまたはPNG、2 MBまで）<input type="file" accept="image/jpeg,image/png" required disabled={busy} onChange={async event => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          setPhoto(null); setError(""); setConsent(false); setPreview(""); setRegenerationKey(null);
          if (!file) return;
          try {
            if (file.size > 2 * 1024 * 1024 || !["image/jpeg","image/png"].includes(file.type))
              throw new Error("2 MB以下のJPEGまたはPNGを選んでください。");
            const image = await createImageBitmap(file);
            const valid = Math.min(image.width, image.height) >= 64 && Math.max(image.width, image.height) <= 4096;
            image.close();
            if (!valid) throw new Error("縦・横ともに64〜4096ピクセルの写真を選んでください。");
            if (input.files?.[0] === file) setPhoto(file);
          } catch (failure) {
            if (input.files?.[0] === file) {
              input.value = "";
              setError(failure instanceof DOMException ? "写真を読み込めませんでした。" : errorText(failure));
            }
          }
        }} /></label>
        {preview && <img className="avatar-preview" src={preview} alt="アップロード前の写真プレビュー" />}
        <label className="checkbox"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} required />
          自分の写真を使用し、アバター生成のためにPerfect Corpへ送信することに同意します。
        </label>
        {!mock && <p className="muted">me.2026には生成結果を保存します。<a href="https://www.perfectcorp.com/perfectbeauty/youcam/privacy-policy-api" target="_blank" rel="noreferrer">Perfect Corpの写真の取り扱い</a></p>}
        <label className="checkbox">
          <input type="checkbox" checked={!!regenerationKey} onChange={event => setRegenerationKey(event.target.checked ? crypto.randomUUID() : null)} />
          同じ写真とスタイルでも新しく生成する
        </label>
        <button className="button primary" disabled={!consent || !photo || !template || Boolean(pending) || busy}>
          <ImagePlus size={17} />{busy ? "処理中…" : "アバターを生成"}
        </button>
      </form>}
    {jobs.issue && <LoadState issue={jobs.issue} retry={jobs.retry} />}
    {pending && <div className="notice" role="status">アバターを生成中です。<button className="text-link" onClick={jobs.retry}>再確認</button></div>}
    {jobs.result?.[0]?.status === "failed" && <p className="muted">前回の生成を完了できませんでした。</p>}
    {saved?.image && <div className="avatar-result">
      <img className="avatar-preview" src={saved.image} alt={"保存した" + year + "年のアバター"} />
      <div><b>{year}年のアバター</b><p className="muted">{saved.provider === "mock" ? "デモ画像" : "Perfect Corpで生成"}</p>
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
