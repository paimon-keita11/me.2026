import {expect, test} from "@playwright/test";

test("past-year profile, isolated chat and submission navigation", async ({page}) => {
  await page.goto("/?login=1");
  await page.getByRole("button",{name:/ケイ.*ITエンジニア/}).click();
  const nav = page.getByRole("navigation",{name:"メインメニュー"});
  await nav.getByRole("button",{name:"年度プロフィール",exact:true}).click();
  await expect(nav.getByRole("button",{name:/分身を探索|AI同士の交流|仲間を探す/})).toHaveCount(0);
  await expect(page.getByRole("heading",{name:"SNSリンク"})).toHaveCount(0);

  const year = page.getByRole("spinbutton",{name:"対象年度"});
  await year.fill("2025");
  await year.press("Tab");
  await expect(page.getByRole("heading",{name:"2025年の分身プロフィール"})).toBeVisible();
  await page.getByLabel("活動・経験").fill("図書室で試し読み会を開いた");
  await page.getByLabel("性格",{exact:true}).fill("慎重");
  await page.getByLabel("一人称").fill("僕");
  await page.getByLabel("話し方").fill("丁寧");
  await page.getByRole("button",{name:"内容を確認"}).click();
  const review = page.getByRole("dialog",{name:"年度プロフィールの確認"});
  await expect(review).toContainText("慎重");
  await review.getByRole("button",{name:"保存する"}).click();
  await expect(page.getByText("年度プロフィールを保存しました。",{exact:true})).toBeVisible();

  await nav.getByRole("button",{name:"ホーム",exact:true}).click();
  const overview = page.getByRole("region",{name:"あなたの分身プロフィール"});
  await expect(overview).toContainText("図書室で試し読み会を開いた");
  await expect(overview.getByRole("alert")).toHaveCount(0);
  await overview.getByRole("button",{name:"この年度の自分と話す"}).click();
  await expect(page.getByRole("heading",{name:"2025年の自分と話す"})).toBeVisible();
  await page.getByRole("button",{name:"2025年に挑戦したことを聞く"}).click();
  const history = page.getByRole("log");
  await expect(history).toContainText("僕が思い出すのは「図書室で試し読み会を開いた」");
  await history.getByText("回答の根拠",{exact:true}).click();
  await expect(history.locator("details")).toContainText("図書室で試し読み会を開いた");
  const chatYear = page.getByLabel("会話する年度");
  await chatYear.selectOption("2026");
  await expect(page.getByRole("button",{name:"2026年に挑戦したことを聞く"})).toBeVisible();
  await expect(history).not.toContainText("図書室で試し読み会を開いた");
  await chatYear.selectOption("2025");
  await expect(history).toContainText("2025年に挑戦したことを教えて。");
});

test("excluded public profile returns 404", async ({request}) => {
  expect((await request.get("/community/submission-test")).status()).toBe(404);
});
