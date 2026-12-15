import {expect, test} from "@playwright/test";

test("landing, demo login, persistence, own chat, rating and report", async ({page}) => {
  await page.goto("/welcome");
  await expect(page.getByRole("heading", {name:/2026年の自分を/})).toBeVisible();
  await page.getByRole("link", {name:"タイムカプセルを開く"}).click();
  await page.getByRole("button", {name:/ケイ.*ITエンジニア/}).click();
  await expect(page.getByRole("heading", {name:"ケイさん、こんにちは。"})).toBeVisible();
  await page.locator(".topbar").getByRole("button",{name:"思い出を追加"}).click();
  const editor = page.getByRole("dialog", {name:"思い出を追加"});
  await editor.getByLabel("タイトル").fill("ブラウザで記録した思い出");
  await editor.getByLabel("発生日").fill("2026-07-09");
  await editor.getByLabel("本文").fill("とてもうれしい日だった。");
  await editor.getByRole("button",{name:"保存する"}).click();
  await expect(page.getByRole("button",{name:/ブラウザで記録した思い出/}).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", {name:"ケイさん、こんにちは。"})).toBeVisible();
  await expect(page.getByRole("dialog", {name:"タイムカプセルを開く"})).toHaveCount(0);
  await page.getByRole("navigation",{name:"メインメニュー"}).getByRole("button",{name:"思い出",exact:true}).click();
  await page.getByRole("textbox",{name:"思い出を検索"}).fill("ブラウザで記録");
  await expect(page.getByText("ブラウザで記録した思い出", {exact:true})).toBeVisible();
  await page.getByRole("button",{name:"マイトーク",exact:true}).click();
  await page.getByRole("textbox",{name:"メッセージ",exact:true}).fill("旅行の思い出は？");
  await page.getByRole("button",{name:"送信する"}).click();
  await expect(page.getByRole("log")).toContainText("京都で過ごした静かな午後");
  const rating = page.getByRole("button",{name:"役に立った",exact:true});
  await rating.click();
  await expect(rating).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button",{name:"年間レポート",exact:true}).click();
  await expect(page.getByRole("heading",{name:"月ごとの思い出"})).toBeVisible();
  await expect(page.locator(".report-number")).toContainText("5");
});

test("public visibility and AI encounter of four turns", async ({page}) => {
  await page.goto("/?login=1");
  await page.getByRole("button",{name:/ケイ.*ITエンジニア/}).click();
  await expect(page.getByRole("heading",{name:"ケイさん、こんにちは。"})).toBeVisible();
  await page.getByRole("button",{name:"マイページ",exact:true}).click();
  await page.getByLabel("公開範囲").selectOption("encounters");
  await page.getByLabel("趣味",{exact:true}).check();
  await page.getByRole("button",{name:"プレビューして確認"}).click();
  await page.getByRole("button",{name:"この内容で保存する"}).click();
  await expect(page.getByRole("status")).toContainText("公開設定を保存しました。");
  await page.getByRole("button",{name:"分身を探索",exact:true}).click();
  await page.locator(".person-card").filter({has:page.getByRole("heading",{name:"ミナ",exact:true})})
    .getByRole("button",{name:"プロフィールを見る"}).click();
  await page.getByRole("button",{name:"AI同士で交流"}).click();
  await page.getByRole("button",{name:"交流を始める"}).click();
  await expect(page.locator(".encounter-line")).toHaveCount(4);
  await expect(page.locator(".encounter-summary")).toContainText("コーヒー");
});

test("interview draft, review, and persona creation", async ({page}) => {
  await page.goto("/?login=1");
  await page.getByRole("button",{name:/ソラ.*旅好き/}).click();
  await page.getByRole("button",{name:"分身をつくる",exact:true}).click();
  await page.getByRole("button",{name:"3問で始める"}).click();
  await page.getByLabel("今年一番頑張ったことは何ですか？").fill("Every day I wrote.");
  await page.getByRole("button",{name:"下書きを保存"}).click();
  await expect(page.getByRole("status")).toContainText("下書きを保存しました。");
  await page.getByRole("button",{name:"次の質問へ"}).click();
  await page.getByRole("button",{name:"スキップ"}).click();
  await page.getByLabel("来年の目標は何ですか？").fill("Write a book.");
  await page.getByRole("button",{name:"回答を確認"}).click();
  await expect(page.getByText("Every day I wrote.",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"分身AIを作成",exact:true}).click();
  await page.getByRole("button",{name:"分身AIと話す",exact:true}).click();
  await expect(page.getByRole("heading",{name:"2026年の自分と話す"})).toBeVisible();
});

test("mobile navigation and dark theme", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({colorScheme:"light"});
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"あなたの2026年"})).toBeVisible();
  await page.getByRole("button",{name:"ダークモードに切り替え"}).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme","dark");
  await page.getByRole("button",{name:"メニュー",exact:true}).click();
  await expect(page.getByRole("navigation",{name:"メインメニュー"})).toBeVisible();
  await page.getByRole("button",{name:"思い出",exact:true}).click();
  await expect(page.getByRole("dialog",{name:"タイムカプセルを開く"})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
