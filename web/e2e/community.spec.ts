import {expect, test} from "@playwright/test";

test("publish a yearly profile, decide an animal, and find eligible people", async ({page}) => {
  await page.goto("/?login=1");
  await page.getByRole("button",{name:/ケイ.*ITエンジニア/}).click();
  await expect(page.getByRole("heading",{name:"ケイさん、こんにちは。"})).toBeVisible();
  await page.getByRole("button",{name:"年度プロフィール", exact:true}).click();
  await page.getByLabel("価値観", {exact:true}).fill("実践");
  await page.getByRole("checkbox",{name:"年度プロフィールを公開する"}).check();
  await page.getByRole("checkbox",{name:"仲間のレコメンドに参加する"}).check();
  await page.getByRole("checkbox",{name:"動物タイプを公開する"}).check();
  await page.getByRole("button",{name:"内容を確認"}).click();
  await page.getByRole("dialog",{name:"年度プロフィールの確認"}).getByRole("button",{name:"保存する"}).click();
  await expect(page.getByText("年度プロフィールを保存しました。")).toBeVisible();

  await page.getByRole("button",{name:"質問に答える"}).click();
  const diagnosis = page.getByRole("dialog",{name:"性格傾向の質問"});
  await expect(diagnosis.locator("select")).toHaveCount(16);
  for (const field of await diagnosis.locator("select").all()) await field.selectOption("3");
  await diagnosis.getByRole("button",{name:"相棒動物を診断する"}).click();
  await expect(page.getByRole("heading",{name:/キツネタイプ/})).toBeVisible();

  await page.getByRole("button",{name:"リンクを登録"}).click();
  const social = page.getByRole("dialog",{name:"SNSリンクを登録"});
  await social.getByLabel("SNSの種類").selectOption("website");
  await social.getByLabel("プロフィールURL").fill("https://example.invalid/me-2026-demo");
  await social.getByRole("button",{name:"保存する"}).click();
  await expect(page.getByRole("link",{name:"Webサイト"})).toBeVisible();
  await page.getByRole("link",{name:"公開プロフィールを見る"}).click();
  await expect(page.getByRole("heading",{name:"ケイ",exact:true})).toBeVisible();
  await expect(page.getByRole("link",{name:"Webサイト"})).toHaveCount(0);

  await page.getByRole("link",{name:"me.2026へ戻る"}).click();
  await expect(page.getByRole("heading",{name:"ケイさん、こんにちは。"})).toBeVisible();
  await page.getByRole("button",{name:"仲間を探す",exact:true}).click();
  await expect(page.getByRole("heading",{name:"あなたと気が合うかもしれない人"})).toBeVisible();
  const candidate = page.locator(".person-card").first();
  await expect(candidate).toContainText("実践");
  await candidate.getByRole("button",{name:"非表示",exact:true}).click();
  await page.getByRole("dialog",{name:"非表示の確認"}).getByRole("button",{name:"確定する"}).click();
  await expect(page.getByRole("heading",{name:"非表示・ブロック"})).toBeVisible();
});
