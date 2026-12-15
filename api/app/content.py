from .db import Memory, User, iso_now

CATEGORIES = ("仕事", "勉強", "恋愛", "家族", "趣味", "旅行", "挑戦", "その他")
EMOTIONS = ("喜び", "悲しみ", "怒り", "不安", "驚き", "期待", "中立")
QUESTIONS = (
    "今年一番頑張ったことは何ですか？", "今年一番悔しかったことは何ですか？",
    "今年一番うれしかったことは何ですか？", "今年初めて挑戦したことは何ですか？",
    "今年やり残したことは何ですか？", "お金と時間のどちらを大切にしていますか？",
    "仕事や勉強で大切にしていることは何ですか？", "尊敬する人物は誰ですか？",
    "自分の長所と短所は何ですか？", "絶対に譲れないものは何ですか？",
    "失敗したときはどのように行動しますか？", "新しいことを始めるときはどのように考えますか？",
    "ストレスを感じたときはどうしますか？", "休日はどのように過ごしていますか？",
    "人生で一番大切なものは何ですか？", "来年の目標は何ですか？",
    "5年後はどうなっていたいですか？", "現在、不安に感じていることは何ですか？",
    "未来の自分に聞きたいことは何ですか？", "未来の自分に伝えたいことは何ですか？",
)
QUICK = (0, 3, 15)
FOLLOW_UP = (
    "一番印象に残った瞬間は何ですか？", "当時の自分に何と声をかけますか？",
    "そこから学んだことは何ですか？", "誰かに伝えたいことはありますか？",
    "今後も大切にしたいことは何ですか？", "次の小さな一歩は何ですか？",
)
DEMOS = {
    "kei": ("ケイ", "ITエンジニア", ["技術", "コーヒー", "旅"], "小さく試して、気づきを残すのが好き。", "AWS資格に合格した", "仕事", "2026-03-14", "朝の勉強を積み重ねてAWS資格に合格した。OSSにも初めて変更を送った。", "僕", "穏やかで率直"),
    "mina": ("ミナ", "フォトグラファー", ["写真", "コーヒー", "旅"], "光と、その場の空気を写真に残しています。", "初めての写真展", "挑戦", "2026-09-21", "初めての写真展を開催。会場で写真の話をできたことがうれしかった。", "私", "柔らかく感覚的"),
    "sora": ("ソラ", "会社員", ["旅", "地図"], "知らない駅で降りるのが好き。", "国内をひとり旅", "旅行", "2026-08-15", "一人で旅に出て、海辺の小さな駅に立ち寄った。", "僕", "短くおおらか"),
    "yuu": ("ユウ", "大学生", ["技術", "ゲーム"], "つくって遊んで学んでいます。", "初めてのアプリ開発", "勉強", "2026-06-08", "仲間と授業の外で初めてアプリを完成させた。", "自分", "好奇心旺盛"),
    "aoi": ("アオイ", "デザイナー", ["写真", "陶芸"], "手を動かして新しいものを見つけたい。", "転職と陶芸への挑戦", "挑戦", "2026-10-04", "転職をきっかけに、気になっていた陶芸教室へ通い始めた。", "私", "慎重で前向き"),
}


def questions(mode, answers):
    if mode == "quick":
        return [QUESTIONS[index] for index in QUICK]
    sources = [answers.get(str(i), "").strip()[:45] for i in range(20)]
    sources = [answer for answer in sources if answer]
    extras = [
        f"「{sources[i % len(sources)]}」について、{prompt}" if sources else prompt
        for i, prompt in enumerate(FOLLOW_UP)
    ]
    return [*QUESTIONS, *extras]


def seed_demo(db, handle, catalog=False):
    name, work, hobbies, bio, title, category, date, body, pronoun, tone = DEMOS[handle]
    profile = {"name": name, "occupation": work, "hobbies": hobbies, "bio": bio, "age": "", "avatar": ""}
    user = User(handle=f"sample-{handle}" if catalog else f"demo-{handle}", profile=profile,
                persona={"pronoun": pronoun, "tone": tone, "answers": [], "challenge": title,
                         "goal": "週に一度、振り返る時間をつくる"},
                demo=True, listed=catalog)
    db.add(user)
    db.flush()
    items = [(title, category, date, body, "喜び")]
    if handle == "kei" and not catalog:
        items += [
            ("オープンソースへの最初の一歩", "挑戦", "2026-10-18", "小さな修正を公開して、レビューをもらった。", "期待"),
            ("京都で過ごした静かな午後", "旅行", "2026-11-23", "久しぶりに予定を決めず、鴨川沿いを歩いた。", "喜び"),
            ("朝のコーヒーを淹れる習慣", "趣味", "2026-12-06", "仕事を始める前の10分を、自分のために使うことにした。", "中立"),
        ]
    for label, tag, day, text, emotion in items:
        memory = Memory(owner=user.id, data={"title": label, "category": tag, "date": day, "body": text,
                         "emotion": emotion, "public": catalog, "updated_at": iso_now()})
        db.add(memory)
        db.flush()
        if catalog:
            user.publication = {"mode": "encounters", "fields": ["occupation", "hobbies", "bio", "challenge", "style"],
                                "memory_ids": [memory.id]}
    return user
