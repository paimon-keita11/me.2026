"use client";

import { useRemote, LoadState } from "./ui";
import { Avatar } from "./visuals";
import type { AvatarJob } from "./avatar-studio";
import type { Snapshot } from "./community";
import type { Memory, Section, User } from "./data";

type Navigate = (section:Section)=>void;

export function YearOverview({user, items, year, setYear, go}: {
  user:User; items:Memory[]; year:number; setYear:(year:number)=>void; go:Navigate;
}) {
  const years = useRemote<number[]>("/community/me");
  return <section className="panel padded year-overview" aria-labelledby="year-overview">
    <div className="panel-header">
      <h2 id="year-overview">あなたの分身プロフィール</h2>
      <label>対象年度<select value={year} onChange={event => setYear(Number(event.target.value))}>
        {[...new Set([...(years.result || [2026]),year])].sort().map(value => <option key={value} value={value}>{value}年</option>)}
      </select></label>
    </div>
    {years.issue && <LoadState issue={years.issue} retry={years.retry} />}
    <YearDetails key={year} user={user} year={year} items={items} go={go} />
  </section>;
}

function YearDetails({user, year, items, go}: {user:User; year:number; items:Memory[]; go:Navigate}) {
  const profile = useRemote<Snapshot>("/community/me/" + year);
  const avatars = useRemote<AvatarJob[]>(year < 2026 ? null : "/avatars?year=" + year);
  const snapshot = profile.result;
  const image = avatars.result?.find(job => job.status === "ready" && job.image);
  const pending = avatars.result?.some(job => job.status === "pending");
  const persona = year === 2026 ? user.persona : null;
  const memories = items.filter(item => Number(item.date.slice(0,4)) === year).slice(0,3);
  if (!snapshot) return <LoadState issue={profile.issue} retry={profile.retry} />;

  return <div className="year-overview-grid">
    <div className="form">
      <div className="panel-kicker">
        {!image && <Avatar name={snapshot.display_name} />}
        <div><h3>{snapshot.display_name} <span className="tag">{year}年</span></h3>
          {year >= 2026 && <p className="muted">{image ? image.provider === "mock" ? "デモ画像" : "人物アバター" : pending ? "アバターを生成中" : "アバター未設定"}</p>}
        </div>
      </div>
      {year >= 2026 && !avatars.result && <LoadState issue={avatars.issue} retry={avatars.retry} />}
      {snapshot.bio && <p>{snapshot.bio}</p>}
      <dl>
        <dt>主な経験・思い出</dt><dd>{[...snapshot.experiences, persona?.challenge, ...memories.map(item => item.title)].filter(Boolean).join("、") || "未登録"}</dd>
        <dt>趣味・価値観</dt><dd>{[...snapshot.interests, ...snapshot.values].join("、") || "未登録"}</dd>
        <dt>得意分野</dt><dd>{snapshot.skills.join("、") || "未登録"}</dd>
        <dt>目標</dt><dd>{[...snapshot.goals, persona?.goal].filter(Boolean).join("、") || "未登録"}</dd>
        <dt>性格・話し方</dt><dd>{[snapshot.personality, snapshot.pronoun, snapshot.tone].filter(Boolean).join("、") || "未登録"}</dd>
      </dl>
      <div className="actions wrap">
        <button className="button primary" onClick={() => go("community")}>年度プロフィールを開く</button>
        <button className="button secondary" onClick={() => go("memories")}>この年度の思い出を見る</button>
      </div>
    </div>
    <div className="form year-next">
      {image?.image && <img className="year-profile-avatar" src={image.image} width={220} height={220}
        alt={year + "年の人物アバター"} />}
      <h3>プロフィールの準備状況</h3>
      <ul>
        <li>年度プロフィール · {snapshot.id ? "保存済み" : "未登録"}</li>
        {year === 2026 && <li>2026年の分身AI · {persona ? "作成済み" : "未作成"}</li>}
        {year >= 2026 && <li>人物アバター（任意） · {image ? "登録済み" : pending ? "生成中" : avatars.result ? "未登録" : "確認中"}</li>}
      </ul>
      {year > new Date().getFullYear() ? <p className="muted">未来の年度はプロフィールを記録できます。</p> :
        snapshot.id || persona ? <button className="button primary" onClick={() => go("chat")}>この年度の自分と話す</button> :
        <p className="muted">年度プロフィールを保存すると、その年の自分と話せます。</p>}
    </div>
  </div>;
}
