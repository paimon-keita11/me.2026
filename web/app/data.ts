export const CATEGORIES = ["仕事", "勉強", "恋愛", "家族", "趣味", "旅行", "挑戦", "その他"] as const;
export const EMOTIONS = ["喜び", "悲しみ", "怒り", "不安", "驚き", "期待", "中立"];
export const DEMOS = [["kei","ケイ","ITエンジニア"],["mina","ミナ","写真家"],["sora","ソラ","旅好き"],["yuu","ユウ","大学生"],["aoi","アオイ","デザイナー"]] as const;
export const PUBLIC_FIELDS = {occupation:"職業", hobbies:"趣味", bio:"自己紹介", avatar:"プロフィール画像", challenge:"2026年に挑戦したこと", goal:"来年の目標", style:"一人称と口調"} as const;
export type Section = "home" | "memories" | "interview" | "chat" | "discover" | "encounters" | "report" | "account" | "community" | "recommendations";
export type Profile = {name:string; occupation:string; hobbies:string[]; bio:string; age:string; avatar:string};
export type Memory = {id:string; date:string; title:string; body:string; category:typeof CATEGORIES[number]; emotion:string; public:boolean};
export type Publication = {mode:"private"|"chat"|"encounters"; fields:(keyof typeof PUBLIC_FIELDS)[]; memory_ids:string[]};
export type Persona = {pronoun:string; tone:string; goal:string; challenge:string};
export type User = {id:string; handle:string; profile:Profile; persona:Persona|null; publication:Publication; demo:boolean};
export type PublicPersona = {id:string; profile:Pick<Profile,"name"> & Partial<Profile>; challenge?:string; goal?:string; mode:Publication["mode"]; common:string[]; memories:Memory[]};
export type ChatMessage = {id:string; role:"user"|"ai"; text:string; created_at:string; rating?:"up"|"down"; citations?:{id:string; title:string}[]};
export type Encounter = {id:string; status:"running"|"completed"|"stopped"|"timed_out"|"failed"; target:string; target_name:string; theme:string; messages:{speaker:string; text:string; created_at:string}[]; report?:{common:string[]; summary:string; interests:Record<string,string[]>; next_theme:string}};
export type ReportData = {total:number; months:number[]; emotions:Record<string,number>; emotion_months:Record<string,number>[]; keywords:[string,number][]; challenges:string[]; year_goal:string; next_goal:string};
export type Health = {status:string; demo_enabled:boolean; persona_provider:string; emotion_provider:string};

export const previewMemories: Memory[] = [
  {id:"preview-1", date:"2026-12-06", title:"朝のコーヒーを淹れる習慣", body:"仕事を始める前の10分を、自分のために。", category:"趣味", emotion:"中立", public:false},
  {id:"preview-2", date:"2026-11-23", title:"京都で過ごした静かな午後", body:"久しぶりに予定を決めず、鴨川沿いを歩いた。", category:"旅行", emotion:"喜び", public:false},
  {id:"preview-3", date:"2026-10-18", title:"オープンソースへの最初の一歩", body:"小さな修正を公開して、レビューをもらった。", category:"挑戦", emotion:"期待", public:false},
  {id:"preview-4", date:"2026-03-14", title:"AWS資格に合格した", body:"朝の勉強を積み重ねた2026年の記録。", category:"仕事", emotion:"喜び", public:false},
];

export class RequestError extends Error {
  status: number;
  constructor(status:number, message:string) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path:string, method = "GET", body?:unknown, signal?:AbortSignal):Promise<T> {
  let response:Response;
  try {
    response = await fetch("/api/v1" + path, {
      method, signal, headers:body === undefined ? {} : {"Content-Type":"application/json"},
      body:body === undefined ? undefined : JSON.stringify(body), cache:"no-store",
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new RequestError(0, "APIに接続できませんでした。接続を確認して、もう一度お試しください。");
  }
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("/auth/"))
      window.dispatchEvent(new Event("me2026:session-expired"));
    const result = await response.json().catch(() => null);
    const issues = result?.issues?.map((item:{message:string}) => item.message.replace(/^Value error, /, ""));
    const limited = "短時間に多くのリクエストが送信されました。しばらく待ってから再度お試しください。";
    const retryAfter = response.headers.get("Retry-After");
    const wait = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) :
      retryAfter ? Math.ceil((Date.parse(retryAfter) - Date.now()) / 1000) : 0;
    const detail = typeof result?.detail === "string" ? result.detail : "";
    const message = response.status === 429
      ? Number.isFinite(wait) && wait > 0
        ? (detail || "利用制限に達しました。") + " " + wait + "秒後に再度お試しください。"
        : detail || limited
      : issues?.join(" ") || detail || "通信に失敗しました。再度お試しください。";
    throw new RequestError(response.status, typeof message === "string" ? message : "入力内容を確認してください。");
  }
  return response.status === 204 ? undefined as T : response.json();
}

export function localDate(value:string) {
  return new Intl.DateTimeFormat("ja-JP", {month:"short", day:"numeric", timeZone:"UTC"}).format(new Date(value.slice(0,10) + "T00:00:00Z"));
}

export function errorText(error:unknown) {
  return error instanceof Error ? error.message : "操作を完了できませんでした。";
}
