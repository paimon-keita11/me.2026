import { expect, test, type Page } from "@playwright/test";

const password = "onboarding-test-only-password";

async function register(page:Page, handle:string, name:string) {
  await page.goto("/?login=1");
  const auth = page.getByRole("dialog",{name:"タイムカプセルを開く"});
  await auth.getByRole("button",{name:"新規登録"}).click();
  await auth.getByLabel("ニックネーム").fill(name);
  await auth.getByLabel("ユーザーID").fill(handle);
  await auth.getByLabel("パスワード").fill(password);
  const response = page.waitForResponse(value => value.url().endsWith("/api/v1/auth/register"));
  await auth.getByRole("button",{name:"アカウントを作成"}).click();
  expect((await response).status()).toBe(201);
  await expect(page.getByRole("heading",{name:"2026年の分身をつくる"})).toBeVisible();
}

test("new PostgreSQL account completes its first time capsule", {tag:"@onboarding"}, async ({page}) => {
  test.setTimeout(65_000);
  page.setDefaultTimeout(10_000);
  const serverErrors:string[] = [];
  page.on("pageerror", error => serverErrors.push(error.message));
  page.on("response", response => {
    if (response.url().includes("/api/v1/") && response.status() >= 500)
      serverErrors.push(response.request().method() + " " + new URL(response.url()).pathname + " " + response.status());
  });
  const handle = "capsule_" + Date.now();
  await register(page,handle,"新規カプセル");
  await page.getByRole("button",{name:"後で作る"}).click();
  await expect(page.getByRole("heading",{name:"新規カプセルさん、こんにちは。"})).toBeVisible();
  await page.getByRole("button",{name:"分身AIをつくる",exact:true}).click();
  await page.getByRole("button",{name:"3問で始める"}).click();
  await page.getByLabel("今年一番頑張ったことは何ですか？").fill("地域の読書会を始めた");
  await page.getByRole("button",{name:"下書きを保存"}).click();
  await expect(page.getByText("下書きを保存しました。")).toBeVisible();
  await page.reload();
  await page.getByRole("button",{name:"3問で始める"}).click();
  await expect(page.getByLabel("今年一番頑張ったことは何ですか？")).toHaveValue("地域の読書会を始めた");
  await page.getByRole("button",{name:"次の質問へ"}).click();
  await page.getByRole("button",{name:"スキップ"}).click();
  await page.getByRole("button",{name:"回答を確認"}).click();
  await page.getByRole("button",{name:"分身AIを作成",exact:true}).click();
  await page.getByRole("button",{name:"ホームに戻る"}).click();

  await page.locator(".topbar").getByRole("button",{name:"思い出を追加"}).click();
  const memory = page.getByRole("dialog",{name:"思い出を追加"});
  await memory.getByLabel("タイトル").fill("初めての読書会");
  await memory.getByLabel("発生日").fill("2026-08-12");
  await memory.getByLabel("本文").fill("図書館で本の感想を交換した。");
  await memory.getByRole("button",{name:"保存する"}).click();
  await expect(page.getByText("初めての読書会",{exact:true})).toBeVisible();

  await page.getByRole("button",{name:"年度プロフィール",exact:true}).click();
  await page.getByLabel("価値観",{exact:true}).fill("実践");
  await page.getByRole("checkbox",{name:"年度プロフィールを公開する"}).check();
  await page.getByRole("checkbox",{name:"仲間のレコメンドに参加する"}).check();
  await page.getByRole("checkbox",{name:"保存した人物アバターを公開する"}).check();
  await page.getByRole("checkbox",{name:"動物タイプを公開する"}).check();
  await page.getByRole("button",{name:"内容を確認"}).click();
  await page.getByRole("dialog",{name:"年度プロフィールの確認"}).getByRole("button",{name:"保存する"}).click();
  await page.getByRole("button",{name:"質問に答える"}).click();
  const diagnosis = page.getByRole("dialog",{name:"性格傾向の質問"});
  await expect(diagnosis.locator("select")).toHaveCount(16);
  for (const field of await diagnosis.locator("select").all()) await field.selectOption("3");
  await diagnosis.getByRole("button",{name:"相棒動物を診断する"}).click();
  await expect(page.getByRole("heading",{name:/キツネタイプ/})).toBeVisible();

  await page.getByRole("button",{name:"リンクを登録"}).click();
  const social = page.getByRole("dialog",{name:"SNSリンクを登録"});
  await social.getByLabel("プロフィールURL").fill("https://github.com/example-user");
  await social.getByRole("button",{name:"保存する"}).click();
  await expect(page.getByRole("link",{name:"GitHub"})).toBeVisible();

  await page.getByRole("button",{name:"マイページ",exact:true}).click();
  await page.getByRole("combobox",{name:"スタイル",exact:true}).selectOption("studio");
  const image = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#134abc";
    ctx.fillRect(0,0,96,96);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.getByLabel(/写真（JPEG/).setInputFiles({name:"synthetic.png",mimeType:"image/png",buffer:Buffer.from(image,"base64")});
  await expect(page.getByAltText("アップロード前の写真プレビュー")).toBeVisible();
  await page.getByRole("checkbox",{name:/本人の写真を使用/}).check();
  await page.getByRole("button",{name:"アバターを生成"}).click();
  await expect(page.getByAltText("保存した2026年のアバター")).toBeVisible();

  await page.getByRole("button",{name:"ホーム",exact:true}).click();
  const overview = page.getByRole("region",{name:"あなたの分身プロフィール"});
  await expect(overview).toContainText("初めての読書会");
  await expect(overview).toContainText("キツネタイプ");
  await expect(overview).toContainText("デモ画像");
  await expect(overview.getByRole("link").first()).toBeVisible();
  await page.getByRole("button",{name:"年度プロフィール",exact:true}).click();
  await page.getByRole("link",{name:"公開プロフィールを見る"}).click();
  await expect(page.getByRole("heading",{name:"新規カプセル",exact:true})).toBeVisible();
  await expect(page.getByRole("link",{name:"GitHub"})).toHaveCount(0);
  await page.getByRole("link",{name:"me.2026へ戻る"}).click();

  await page.getByRole("button",{name:"マイトーク",exact:true}).click();
  await page.getByRole("textbox",{name:"メッセージ",exact:true}).fill("思い出を教えて");
  await page.getByRole("button",{name:"送信する"}).click();
  await expect(page.getByRole("log")).toContainText("思い出を教えて");
  await expect(page.getByRole("log")).toContainText("初めての読書会");

  await page.getByRole("button",{name:"マイページ",exact:true}).click();
  await page.getByRole("button",{name:"ログアウト"}).click();
  await expect(page.getByRole("heading",{name:"あなたの2026年"})).toBeVisible();
  await page.getByRole("button",{name:"ログイン",exact:true}).click();
  const auth = page.getByRole("dialog",{name:"タイムカプセルを開く"});
  await auth.getByLabel("ユーザーID").fill(handle);
  await auth.getByLabel("パスワード").fill(password);
  await auth.locator("form").getByRole("button",{name:"ログイン"}).click();
  await expect(page.getByRole("heading",{name:"新規カプセルさん、こんにちは。"})).toBeVisible();
  await page.reload();
  await expect(overview).toContainText("デモ画像");
  await expect(overview).toContainText("初めての読書会");
  await page.getByRole("button",{name:"年度プロフィール",exact:true}).click();
  const year = page.getByRole("spinbutton",{name:"対象年度"});
  await year.fill("2027");
  await year.press("Tab");
  await expect(page.getByRole("heading",{name:"2027年の分身プロフィール"})).toBeVisible();
  await page.getByLabel("表示名").fill("未来のカプセル");
  await page.getByRole("button",{name:"内容を確認"}).click();
  await page.getByRole("dialog",{name:"年度プロフィールの確認"}).getByRole("button",{name:"保存する"}).click();
  await page.getByRole("button",{name:"別の年度と比較"}).click();
  const compare = page.getByRole("dialog",{name:/年度.*比較/});
  await expect(compare.getByRole("heading",{name:"2026年",exact:true})).toBeVisible();
  await expect(compare.getByRole("heading",{name:"2027年",exact:true})).toBeVisible();
  await compare.getByRole("button",{name:"閉じる"}).click();
  await page.getByRole("button",{name:"ホーム",exact:true}).click();
  await expect(overview).toContainText("未来のカプセル");
  await expect(overview).not.toContainText("初めての読書会");
  await expect(overview).not.toContainText("デモ画像");

  await page.getByRole("button",{name:"マイページ",exact:true}).click();
  await page.getByRole("button",{name:"アカウントを削除",exact:true}).click();
  await page.getByRole("button",{name:"アカウントを削除する",exact:true}).click();
  await expect(page.getByRole("heading",{name:"あなたの2026年"})).toBeVisible();
  expect(serverErrors).toEqual([]);
});

test("mobile account defers onboarding and sees a sign-in prompt when the session expires", {tag:"@onboarding"}, async ({page,context}) => {
  await page.setViewportSize({width:390,height:844});
  await register(page,"mobile_" + Date.now(),"モバイルユーザー");
  await page.getByRole("button",{name:"後で作る"}).click();
  await expect(page.getByRole("region",{name:"あなたの分身プロフィール"})).toContainText("未作成");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await context.clearCookies();
  await page.getByRole("button",{name:"メニュー",exact:true}).click();
  await page.getByRole("button",{name:"年度プロフィール",exact:true}).click();
  await expect(page.getByRole("dialog",{name:"タイムカプセルを開く"})).toBeVisible();
  await expect(page.getByText(/ログインの有効期限が切れました/)).toBeVisible();
});
