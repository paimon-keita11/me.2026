"use client";

import { useEffect, useRef, useState } from "react";
import { CircleAlert, X } from "lucide-react";
import { api, errorText } from "./data";

export function Title({label, title, description}: {label:string; title:string; description:string}) {
  return <div className="page-intro"><p className="overline"><span />{label}</p><h1>{title}</h1><p>{description}</p></div>;
}
export function Issue({message}: {message:string}) {
  return message ? <p className="error" role="alert"><CircleAlert size={17} />{message}</p> : null;
}

export function Modal({title, close, children}: {title:string; close:()=>void; children:React.ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="dialog native" onCancel={event => {event.preventDefault(); close();}} aria-label={title}>
    <div className="dialog-head"><h2>{title}</h2><button type="button" className="icon-button" aria-label="閉じる" onClick={close}><X size={21} /></button></div>
    {children}
  </dialog>;
}

export function useRemote<T>(path:string|null) {
  const [result, setResult] = useState<T|null>(null);
  const [issue, setIssue] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setResult(null); setIssue("");
    if (!path) return;
    const controller = new AbortController();
    api<T>(path, "GET", undefined, controller.signal)
      .then(setResult).catch(error => { if (error.name !== "AbortError") setIssue(errorText(error)); });
    return () => controller.abort();
  }, [path, attempt]);
  const retry = () => setAttempt(value => value + 1);
  return {result, setResult, issue, setIssue, retry};
}

export function LoadState({issue, retry}: {issue:string; retry:()=>void}) {
  return issue ? <div className="panel padded"><Issue message={issue} /><button className="button secondary" onClick={retry}>再読み込み</button></div> :
    <p className="loading" role="status">読み込み中…</p>;
}
