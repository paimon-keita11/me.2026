import { CalendarDays, CodeXml, Coffee, MapPin, Orbit, Sparkles } from "lucide-react";

export const categoryIcons = {仕事: CodeXml, 勉強: CodeXml, 恋愛: Sparkles, 家族: CalendarDays, 趣味: Coffee, 旅行: MapPin, 挑戦: Sparkles, その他: CalendarDays};
export const emotionColor: Record<string, string> = {喜び:"#7460f5", 悲しみ:"#60a5fa", 怒り:"#f87171", 不安:"#e879b8", 驚き:"#fb923c", 期待:"#22ae9c", 中立:"#94a3b8"};

export function Capsule() {
  return <div className="capsule" aria-hidden="true">
    <div className="capsule-grid" />
    <i className="orbit orbit-1" /><i className="orbit orbit-2" /><i className="orbit orbit-3" /><i className="orbit orbit-4" />
    <i className="star star-1" /><i className="star star-2" /><i className="star star-3" /><i className="star star-4" />
    <div className="capsule-halo" /><div className="capsule-core"><Orbit strokeWidth={1} size={39} /><b>2026</b></div>
  </div>;
}

export function Avatar({name, image, color = 0}: {name:string; image?:string; color?:number}) {
  return <span className={"avatar avatar-" + (color % 5)} aria-hidden="true">{image
    ? <img src={image} referrerPolicy="no-referrer" alt="" /> : name.slice(0, 1)}</span>;
}
