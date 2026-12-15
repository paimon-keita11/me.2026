import Link from "next/link";
import { ArrowDownRight, AudioLines, CalendarDays, Clock3, Orbit, Sparkles } from "lucide-react";
import { Capsule } from "../visuals";

export default function Welcome() {
  return <main className="welcome">
    <nav className="welcome-nav"><Link className="brand" href="/"><Orbit size={27} /> me<span>.2026</span></Link><Link className="button secondary" href="/?login=1">ログイン</Link></nav>
    <section className="welcome-hero">
      <div><p className="overline"><Clock3 size={15} /> 2026 TIME CAPSULE</p><h1>2026年の自分を、<br />未来に残そう。</h1><p>過ごした日々、心が動いた瞬間、今の価値観。<br />思い出を集めて、いつかの自分と話せる場所をつくる。</p><Link className="button primary" href="/?login=1">タイムカプセルを開く <ArrowDownRight size={18} /></Link></div>
      <div className="welcome-art"><Capsule /></div>
    </section>
    <div className="welcome-grid">
      <article><CalendarDays /><h2>思い出を記録</h2><p>小さな出来事も、あなたの2026年の一部。</p></article>
      <article><Sparkles /><h2>分身AIを作成</h2><p>インタビューで今の自分の言葉を残す。</p></article>
      <article><AudioLines /><h2>自分と話す</h2><p>記録をひもとき、分身AIと対話する。</p></article>
    </div>
  </main>;
}
