"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, AudioLines, BarChart3, CalendarDays, ChevronRight, Compass, Database, HeartHandshake, House, LogIn, Menu, Moon, Orbit, Plus, Sparkles, Sun, UserRound, UsersRound, X } from "lucide-react";
import { api, DEMOS, errorText, Health, Memory, previewMemories, PublicPersona, RequestError, Section, User } from "./data";
import { Avatar, Capsule, categoryIcons } from "./visuals";
import { Account, Chat, Discover, Encounters, Interview, Memories, Report } from "./views";
import { Modal } from "./ui";
import { CommunityProfiles, CommunityRecommendations } from "./community";
import { YearOverview } from "./year-overview";

const navigation = [
  ["home", "ホーム", House], ["memories", "思い出", CalendarDays], ["interview", "分身をつくる", Sparkles],
  ["chat", "マイトーク", AudioLines], ["discover", "分身を探索", Compass], ["encounters", "AI同士の交流", UsersRound],
  ["recommendations", "仲間を探す", HeartHandshake], ["report", "年間レポート", BarChart3],
  ["community", "年度プロフィール", UserRound], ["account", "マイページ", UserRound],
] as const;

export default function Workspace() {
  const [section, setSection] = useState<Section>("home");
  const [year, setYear] = useState(2026);
  const [user, setUser] = useState<User|null>(null);
  const [health, setHealth] = useState<Health|null>(null);
  const [items, setItems] = useState<Memory[]>([]);
  const [target, setTarget] = useState<PublicPersona|null>(null);
  const [login, setLogin] = useState(false);
  const [afterLogin, setAfterLogin] = useState<Section>("home");
  const [reading, setReading] = useState<string|undefined>();
  const [editNew, setEditNew] = useState(false);
  const [menu, setMenu] = useState(false);
  const [dark, setDark] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setDark(localStorage.getItem("me2026-theme") === "dark" ||
      (!localStorage.getItem("me2026-theme") && matchMedia("(prefers-color-scheme: dark)").matches));
    const url = new URL(window.location.href);
    const requestedLogin = url.searchParams.has("login");
    if (requestedLogin) {
      url.searchParams.delete("login");
      window.history.replaceState(window.history.state, "", url);
    }
    api<User>("/users/me").then(next => {
      setUser(next);
      if (!next.demo && !next.persona) setSection("interview");
    }).catch(error => {
      if (requestedLogin) setLogin(true);
      if (!(error instanceof RequestError && error.status === 401)) setNotice("APIに接続できないため、サンプルを表示しています。");
    });
    api<Health>("/health").then(setHealth).catch(() => null);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);

  useEffect(() => {
    if (!user?.id) return;
    const controller = new AbortController();
    api<Memory[]>("/memories", "GET", undefined, controller.signal)
      .then(setItems).catch(error => { if (error.name !== "AbortError" && !(error instanceof RequestError && error.status === 401)) setNotice(errorText(error)); });
    return () => controller.abort();
  }, [user?.id]);

  useEffect(() => {
    if (!user) return;
    function expire() {
      setUser(null); setItems([]); setTarget(null); setReading(undefined); setEditNew(false);
      setAfterLogin("home"); setSection("home"); setYear(2026); setLogin(true);
      setNotice("ログインの有効期限が切れました。もう一度ログインしてください。");
    }
    window.addEventListener("me2026:session-expired", expire);
    return () => window.removeEventListener("me2026:session-expired", expire);
  }, [user]);

  const go = (next:Section) => {
    setMenu(false);
    if (!user && next !== "home") {
      setAfterLogin(next);
      setLogin(true);
      return;
    }
    if (user && !user.persona && (next === "chat" || next === "encounters")) {
      setTarget(null); setSection("interview"); setNotice("この機能を利用するには、先に分身AIを作成してください。");
      window.scrollTo({top:0});
      return;
    }
    if (next !== "memories") setReading(undefined);
    setSection(next);
    if (next !== "chat" && next !== "encounters") setTarget(null);
    window.scrollTo({top:0});
  };
  const openAuth = () => { setAfterLogin("home"); setLogin(true); };
  const add = () => { setReading(undefined); setEditNew(true); go("memories"); };
  const markTheme = () => {
    localStorage.setItem("me2026-theme", dark ? "light" : "dark");
    setDark(!dark);
  };
  const displayItems = user ? items : previewMemories;
  const activeTitle = navigation.find(([key]) => key === section)?.[1];
  const demo = health?.persona_provider === "mock" || !health;
  const signedOut = () => { setUser(null); setItems([]); setTarget(null); setReading(undefined); setEditNew(false); setYear(2026); setSection("home"); };

  return <div className="shell">
    {menu && <button className="drawer-backdrop" aria-label="メニューを閉じる" onClick={() => setMenu(false)} />}
    <aside className={"sidebar " + (menu ? "open" : "")}>
      <Link className="brand" href="/welcome"><span className="brand-icon"><Orbit size={23} /></span><span>me<span>.2026</span></span></Link>
      <nav aria-label="メインメニュー">
        <div className="nav-group-label">マイカプセル</div>
        {navigation.map(([key,label,Icon], index) => <div key={key}>
          {index === 4 && <div className="nav-group-label">交流と振り返り</div>}
          <button className={"nav-link " + (key === section ? "active" : "")} aria-current={section === key ? "page" : undefined}
            onClick={() => { if (key === "chat" || key === "encounters") setTarget(null); go(key); }}>
            <Icon size={18} strokeWidth={1.8} />{label}{section === key && <span className="nav-dot" />}
          </button>
        </div>)}
      </nav>
      <div className="sidebar-bottom"><Link href="/welcome" className="about-link">me.2026について <ArrowUpRight size={14} /></Link>
        <button className="identity" onClick={() => user ? go("account") : openAuth()}>
          <Avatar name={user?.profile.name || "ケイ"} image={user?.profile.avatar} />
          <span><b>{user?.profile.name || "ゲスト"}</b><small>{user ? user.demo ? "デモアカウント" : "マイアカウント" : "サンプルを表示中"}</small></span>
          <ChevronRight size={15} />
        </button>
      </div>
    </aside>
    <div className="content">
      <header className="topbar"><div className="breadcrumbs">
        <button className="icon-button mobile-menu" aria-label="メニュー" onClick={() => setMenu(true)}><Menu size={20} /></button>
        <span>マイカプセル</span><ChevronRight size={14} /><b>{activeTitle}</b></div>
        <div className="top-actions">{demo && <span className="demo-badge"><i />デモモード</span>}
          <button className="icon-button" aria-label={dark ? "ライトモードに切り替え" : "ダークモードに切り替え"} onClick={markTheme}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
          {!user && <button className="button secondary header-login" onClick={openAuth}><LogIn size={16} /> ログイン</button>}
          <button className="button primary top-add" onClick={add}><Plus size={17} /> 思い出を追加</button>
        </div>
      </header>
      <main className="main">
        {notice && <div className="notice" role="status">{notice}<button className="icon-button" aria-label="通知を閉じる" onClick={() => setNotice("")}><X size={16} /></button></div>}
        {section === "home" && <Dashboard user={user} items={displayItems} go={go} add={add} openMemory={id => {setReading(id); go("memories");}}>
          {user && <YearOverview key={user.id} user={user} items={items} year={year} setYear={setYear} go={go} />}
        </Dashboard>}
        {user && <>
          {section === "memories" && <Memories key={reading || "list"} initialId={reading} items={items} update={setItems} createNow={editNew} closeCreate={() => setEditNew(false)} />}
          {section === "interview" && <Interview firstRun={!user.persona} onCreated={setUser} openChat={() => go("chat")} openHome={() => go("home")} />}
          {section === "chat" && <Chat key={target?.id || "self"} user={user} target={target} go={go} provider={health?.persona_provider} />}
          {section === "discover" && <Discover onChat={person => { setTarget(person); go("chat"); }}
            onEncounter={person => { setTarget(person); go("encounters"); }} />}
          {section === "encounters" && <Encounters user={user} initial={target} openSettings={() => go("account")} />}
          {section === "report" && <Report />}
          {section === "community" && <CommunityProfiles year={year} setYear={setYear} />}
          {section === "recommendations" && <CommunityRecommendations configure={() => go("community")} />}
          {section === "account" && <Account avatarYear={year} user={user} memories={items} update={setUser} signedOut={signedOut} />}
        </>}
      </main>
    </div>
    {login && <AuthDialog demoEnabled={health?.demo_enabled !== false} close={() => { setLogin(false); setEditNew(false); }}
      onLogin={next => { setUser(next); setLogin(false); setSection(next.demo ? afterLogin : next.persona ? "home" : "interview"); setNotice(""); window.scrollTo({top:0}); }} />}
  </div>;
}

function AuthDialog({demoEnabled, close, onLogin}: {demoEnabled:boolean; close:()=>void; onLogin:(user:User)=>void}) {
  const [mode, setMode] = useState<"login"|"register">("login");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function authenticate(path:string, values:Record<string, unknown>) {
    setBusy(true); setError("");
    try { onLogin(await api<User>("/auth/" + path, "POST", values)); }
    catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }
  return <Modal title="タイムカプセルを開く" close={close}>
    {demoEnabled && <><p className="muted">架空のユーザーを選んで、記録や分身AIとの会話を試せます。</p>
    <div className="demo-choices">{DEMOS.map(([handle,name,label],index) =>
      <button disabled={busy} className="demo-choice" key={handle} onClick={() => void authenticate("demo", {handle})}><Avatar name={name} color={index} /><span><b>{name}</b><small>{label}</small></span><ChevronRight size={16} /></button>)}</div></>}
    <div className="form-switch"><button type="button" className={mode === "login" ? "selected" : ""} onClick={() => setMode("login")}>ログイン</button>
    <button type="button" className={mode === "register" ? "selected" : ""} onClick={() => setMode("register")}>新規登録</button></div>
    <form className="form" onSubmit={event => {event.preventDefault(); void authenticate(mode, Object.fromEntries(new FormData(event.currentTarget)));}}>
      {mode === "register" && <label>ニックネーム<input name="name" autoComplete="nickname" required maxLength={50} /></label>}
      <label>ユーザーID<input name="handle" autoComplete="username" required pattern="[a-z0-9_]{3,32}" title="英小文字・数字・アンダースコアで3〜32文字" /></label>
      <label>パスワード<input type="password" name="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={10} maxLength={128} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="button primary" disabled={busy}>{busy ? "接続中…" : mode === "login" ? "ログイン" : "アカウントを作成"}</button>
    </form>
  </Modal>;
}

function Dashboard({user, items, go, add, openMemory, children}: {user:User|null; items:Memory[]; go:(page:Section)=>void; add:()=>void; openMemory:(id:string)=>void; children?:React.ReactNode}) {
  const ready = !!user?.persona || !user;
  const counts = Array.from({length:12}, (_,i) => items.filter(item => Number(item.date.slice(5,7)) === i + 1).length);
  const active = counts.filter(Boolean).length;
  const max = Math.max(1, ...counts);
  const recent = items.slice(0,3);
  return <>
    <div className="page-intro"><p className="overline"><span /> MY TIME CAPSULE</p>
      <h1>{user ? user.profile.name + "さん、こんにちは。" : "あなたの2026年"}</h1>
      <p>2026年の自分を知り、未来の仲間と出会う。</p>
    </div>
    {children}
    <div className="dashboard-top">
      <section className="hero"><Capsule /><div className="hero-copy">
        <p className="hero-label"><Sparkles size={15} /> 2026 タイムカプセル</p>
        <h2>2026年の自分を、<br />未来に残そう。</h2>
        <p>思い出と、今のあなたの言葉を集めて、<br />この年の自分にまた会える場所を。</p>
        <button className="button hero-button" onClick={() => go(ready ? "chat" : "interview")}>
          {ready ? "分身AIと話す" : "分身AIをつくる"}<ArrowRight size={17} />
        </button>
      </div></section>
      <section className="panel side-card">
        <div className="panel-kicker"><span className="mini-icon"><Database size={18} /></span><h2>カプセルの中身</h2></div>
        <div className="metrics"><div><strong>{items.length}</strong><span>思い出</span></div><div><strong>{active}</strong><span>記録した月</span></div></div>
        <div className="status-line"><i className={ready ? "ready" : ""} /><div><b>{ready ? "分身AIが話せる状態です" : "分身AIをつくりましょう"}</b><small>{user ? "2026年のあなた" : "ケイ · サンプルの分身"}</small></div></div>
        <button className="text-link" onClick={() => go("interview")}>{ready ? "インタビューを開く" : "インタビューを始める"}<ArrowRight size={16} /></button>
      </section>
    </div>
    <div className="dashboard-bottom">
      <section className="panel recent"><div className="panel-header"><div><h2>最近の思い出</h2><p>2026年に残した出来事</p></div><button className="text-link" onClick={() => go("memories")}>すべて見る <ChevronRight size={16} /></button></div>
        {recent.length ? recent.map((item,index) => {
          const Icon = categoryIcons[item.category];
          return <button key={item.id} className="recent-row" onClick={() => user ? openMemory(item.id) : go("memories")}>
            <span className={"memory-icon memory-icon-" + index}><Icon size={19} /></span>
            <span className="recent-title"><b>{item.title}</b><small>{item.date.replaceAll("-", ".")} ・ {item.category}</small></span>
            <span className="tag">{item.emotion}</span><ChevronRight className="row-chevron" size={16} />
          </button>;
        }) : <div className="empty"><CalendarDays size={24} /><p>最初の思い出を残しましょう。</p><button className="button secondary" onClick={add}>思い出を追加</button></div>}
      </section>
      <section className="panel activity"><div className="panel-header"><div><h2>記録の足あと</h2><p>2026年の月別記録</p></div><span className="mini-icon"><BarChart3 size={18} /></span></div>
        <div className="mini-chart" aria-label={counts.map((count,index) => (index+1) + "月 " + count + "件").join("、")}>
          {counts.map((count,index) => <div key={index} title={(index+1) + "月 " + count + "件"}><i style={{height: count ? (22 + (count / max) * 65) + "%" : "9%"}} className={count ? "filled" : ""} /><small>{index+1}</small></div>)}
        </div>
        <button className="text-link" onClick={() => go("report")}>年間レポートを見る <ArrowRight size={16} /></button>
      </section>
    </div>
  </>;
}
