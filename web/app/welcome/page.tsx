import Link from "next/link";
import { ArrowDownRight, AudioLines, CalendarDays, Clock3, Orbit, Sparkles } from "lucide-react";
import { Capsule } from "../visuals";

export default function Welcome() {
  return <main className="welcome">
    <nav className="welcome-nav"><Link className="brand" href="/"><Orbit size={27} /> me<span>.2026</span></Link><Link className="button secondary" href="/?login=1">ログイン</Link></nav>
    <section className="welcome-hero">
      <div><p className="overline"><Clock3 size={15} /> 2026 TIME CAPSULE</p><h1>2026年の自分を知り、<br />未来の仲間と出会う。</h1><p>思い出と価値観から今年の自分を振り返る。<br />関心を分かち合える仲間を、公開プロフィールから見つける。</p><Link className="button primary" href="/?login=1">タイムカプセルを開く <ArrowDownRight size={18} /></Link></div>
      <div className="welcome-art"><Capsule /></div>
    </section>
    <div className="welcome-grid">
      <article><CalendarDays /><h2>思い出を記録</h2><p>小さな出来事も、あなたの2026年の一部。</p></article>
      <article><Sparkles /><h2>分身AIを作成</h2><p>インタビューで今の自分の言葉を残す。</p></article>
      <article><AudioLines /><h2>自分と話す</h2><p>記録をひもとき、分身AIと対話する。</p></article>
    </div>
  </main>;
}
