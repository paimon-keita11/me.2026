import Link from "next/link";
import { ArrowDownRight, AudioLines, CalendarDays, Clock3, Orbit, Sparkles } from "lucide-react";
import { Capsule } from "../visuals";

export default function Welcome() {
  return <main className="welcome">
    <nav className="welcome-nav"><Link className="brand" href="/"><Orbit size={27} /> me<span>.2026</span></Link><Link className="button secondary" href="/?login=1">ログイン</Link></nav>
    <section className="welcome-hero">
      <div><p className="overline"><Clock3 size={15} /> 2026 TIME CAPSULE</p><h1>2026年のあなたを、<br />未来に残す。</h1><p>思い出、価値観、話し方を記録する。<br />話したい年度を選んで、当時の自分と対話する。</p><Link className="button primary" href="/?login=1">タイムカプセルを開く <ArrowDownRight size={18} /></Link></div>
      <div className="welcome-art"><Capsule /></div>
    </section>
    <div className="welcome-grid">
      <article><CalendarDays /><h2>思い出を記録</h2><p>小さな出来事も、あなたの2026年の一部。</p></article>
      <article><Sparkles /><h2>年度を選んで話す</h2><p>その年の経験や価値観を振り返る。</p></article>
      <article><AudioLines /><h2>回答の根拠を見る</h2><p>分身AIが参照した思い出を開く。</p></article>
    </div>
  </main>;
}
