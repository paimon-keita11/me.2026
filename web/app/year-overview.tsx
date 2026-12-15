"use client";

import Link from "next/link";
import { useRemote, LoadState } from "./ui";
import { Avatar } from "./visuals";
import type { AvatarJob } from "./avatar-studio";
import type { RecommendationResponse, Snapshot } from "./community";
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
  const avatars = useRemote<AvatarJob[]>("/avatars?year=" + year);
  const snapshot = profile.result;
  const image = avatars.result?.find(job => job.status === "ready");
  const pending = avatars.result?.some(job => job.status === "pending");
  const persona = year === 2026 ? user.persona : null;
  const memories = year === 2026 ? items.slice(0,3) : [];
  if (!snapshot) return <LoadState issue={profile.issue} retry={profile.retry} />;

  return <div className="year-overview-grid">
    <div className="form">
      <div className="panel-kicker">
        <Avatar name={snapshot.display_name} image={image?.image || undefined} />
        <div><h3>{snapshot.display_name} <span className="tag">{year}年</span></h3>
          <p className="muted">{image ? image.provider === "mock" ? "デモ画像" : "人物アバター" : pending ? "アバターを生成中" : "アバター未設定"}</p>
        </div>
      </div>
      {!avatars.result && <LoadState issue={avatars.issue} retry={avatars.retry} />}
      {snapshot.bio && <p>{snapshot.bio}</p>}
      <dl>
        <dt>主な経験・思い出</dt><dd>{[...snapshot.experiences, persona?.challenge, ...memories.map(item => item.title)].filter(Boolean).join("、") || "未登録"}</dd>
        <dt>趣味・価値観</dt><dd>{[...snapshot.interests, ...snapshot.values].join("、") || "未登録"}</dd>
        <dt>目標</dt><dd>{[...snapshot.goals, persona?.goal].filter(Boolean).join("、") || "未登録"}</dd>
        <dt>性格傾向・動物タイプ</dt><dd>{snapshot.diagnosis?.stale ? "プロフィール更新後の再診断が必要です。" :
          snapshot.diagnosis ? <>{snapshot.diagnosis.animal.name}タイプ · {snapshot.diagnosis.summary}<br /><small>{snapshot.diagnosis.provider === "adaption" ? "Adaptionによる要約" : "ルールベース診断"}</small></> : "未診断（任意）"}</dd>
      </dl>
      <div className="actions wrap">
        <button className="button primary" onClick={() => go("community")}>プロフィールと診断を開く</button>
        <button className="button secondary" onClick={() => go("account")}>アバターの設定</button>
      </div>
    </div>
    <div className="form year-next">
      <h3>プロフィールの準備状況</h3>
      <ul>
        <li>年度プロフィール · {snapshot.id ? "保存済み" : "未登録"}</li>
        {year === 2026 && <li>2026年の分身AI · {persona ? "作成済み" : "未作成"}</li>}
        <li>人物アバター（任意） · {image ? "登録済み" : pending ? "生成中" : avatars.result ? "未登録" : "確認中"}</li>
        <li>性格診断（任意） · {snapshot.diagnosis?.stale ? "再診断待ち" : snapshot.diagnosis ? "診断済み" : "未診断"}</li>
      </ul>
      <h3>おすすめのユーザー</h3>
      {snapshot.public && snapshot.recommend ? <SuggestedPeople year={year} /> :
        <p className="muted">年度プロフィールの公開と、レコメンドへの参加を有効にすると表示されます。</p>}
    </div>
  </div>;
}

function SuggestedPeople({year}: {year:number}) {
  const suggestions = useRemote<RecommendationResponse>("/community/recommendations?year=" + year);
  if (!suggestions.result) return <LoadState issue={suggestions.issue} retry={suggestions.retry} />;
  const items = suggestions.result.items.slice(0,3);
  if (!items.length) return <p className="muted">この年度に共通点のある参加者はまだいません。</p>;
  return <ul>{items.map(person => <li key={person.id}>
    <Link className="text-link" href={"/community/" + person.id}>{person.display_name}</Link>
    <small className="suggestion-reason">{person.reason}</small>
  </li>)}</ul>;
}
