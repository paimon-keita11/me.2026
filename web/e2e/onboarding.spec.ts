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
  await expect(page.getByRole("heading",{name:"年度プロフィール",exact:true})).toBeVisible();
}

test("new account completes its first time capsule", {tag:"@onboarding"}, async ({page}) => {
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
  await page.locator(".topbar").getByRole("button",{name:"思い出を追加"}).click();
  const memory = page.getByRole("dialog",{name:"思い出を追加"});
  await memory.getByLabel("タイトル").fill("初めての読書会");
  await memory.getByLabel("発生日").fill("2026-08-12");
  await memory.getByLabel("本文").fill("図書館で本の感想を交換した。");
  await memory.getByRole("button",{name:"保存する"}).click();
  await expect(page.getByText("初めての読書会",{exact:true})).toBeVisible();

  await page.getByRole("button",{name:"年度プロフィール",exact:true}).click();
  await page.getByLabel("価値観",{exact:true}).fill("実践");
  await page.getByRole("button",{name:"内容を確認"}).click();
  await page.getByRole("dialog",{name:"年度プロフィールの確認"}).getByRole("button",{name:"保存する"}).click();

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
  await page.getByRole("checkbox",{name:/自分の写真を使用し、アバター生成のためにPerfect Corpへ送信することに同意/}).check();
  await page.getByRole("button",{name:"アバターを生成"}).click();
  await expect(page.getByAltText("保存した2026年のアバター")).toBeVisible();

  await page.getByRole("button",{name:"ホーム",exact:true}).click();
  const overview = page.getByRole("region",{name:"あなたの分身プロフィール"});
  await expect(overview).toContainText("初めての読書会");
  await expect(overview).toContainText("デモ画像");
  await expect(overview.getByAltText("2026年の人物アバター")).toBeVisible();
  await page.getByRole("button",{name:"マイトーク",exact:true}).click();
  await page.getByRole("textbox",{name:"メッセージ",exact:true}).fill("思い出を教えて");
  await page.getByRole("button",{name:"送信する"}).click();
  await expect(page.getByRole("log")).toContainText("思い出を教えて");
  await expect(page.getByRole("log")).toContainText("初めての読書会");
  await page.getByText("回答の根拠",{exact:true}).click();
  await page.getByRole("button",{name:"初めての読書会 · 2026-08-12"}).click();
  const evidence = page.getByRole("dialog",{name:"思い出を編集"});
  await expect(evidence.getByLabel("本文")).toHaveValue("図書館で本の感想を交換した。");
  await evidence.getByRole("button",{name:"閉じる"}).click();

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
  await page.getByLabel("価値観",{exact:true}).fill("継続");
  await page.getByLabel("得意分野",{exact:true}).fill("読書会の運営");
  await page.getByRole("button",{name:"内容を確認"}).click();
  await page.getByRole("dialog",{name:"年度プロフィールの確認"}).getByRole("button",{name:"保存する"}).click();
  await page.getByRole("button",{name:"別の年度と比較"}).click();
  const compare = page.getByRole("dialog",{name:/年度.*比較/});
  await expect(compare.getByRole("heading",{name:"2026年",exact:true})).toBeVisible();
  await expect(compare.getByRole("heading",{name:"2027年",exact:true})).toBeVisible();
  await expect(compare.getByRole("heading",{name:"2026年から2027年への変化"})).toBeVisible();
  await expect(compare.getByText("追加 · 継続",{exact:true})).toBeVisible();
  await expect(compare.getByText("記録から外れた項目 · 実践",{exact:true})).toBeVisible();
  await expect(compare.getByText("追加 · 読書会の運営",{exact:true})).toBeVisible();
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

test("mobile account opens its profile and sees a sign-in prompt when the session expires", {tag:"@onboarding"}, async ({page,context}) => {
  await page.setViewportSize({width:390,height:844});
  await register(page,"mobile_" + Date.now(),"モバイルユーザー");
  await page.getByRole("button",{name:"メニュー",exact:true}).click();
  await page.getByRole("button",{name:"ホーム",exact:true}).click();
  await expect(page.getByRole("region",{name:"あなたの分身プロフィール"})).toContainText("未作成");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await context.clearCookies();
  await page.getByRole("button",{name:"メニュー",exact:true}).click();
  await page.getByRole("button",{name:"年度プロフィール",exact:true}).click();
  await expect(page.getByRole("dialog",{name:"タイムカプセルを開く"})).toBeVisible();
  await expect(page.getByText(/ログインの有効期限が切れました/)).toBeVisible();
});
