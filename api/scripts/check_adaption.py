"""Explicitly check Adaption access using a fictional persona."""
import argparse
import logging
import os
import sys
from pathlib import Path

from app.adaption_provider import ADAPTION_BASE_URL, SOURCE_RULES, inference_options, response_text
INSTRUCTIONS = (
    "あなたは架空のユウキを再現した2026年時点の分身AIです。"
    "設定を根拠に、一人称は「俺」、親しみやすい日本語で、ときどき関西弁を使い、2〜3文で答えてください。"
    "実在の本人であると主張しないでください。"
    + SOURCE_RULES
)
SYNTHETIC_INPUT = """【架空のペルソナ】
名前：ユウキ
性格：好奇心旺盛で負けず嫌い
対象年度：2026年
経験：AWS認定資格を3つ取得した。初めてCTFに参加した。OSSへのプルリクエストがマージされた。
技術ブログを書き始め、AIモデルの学習にも挑戦した。
趣味：プログラミング、セキュリティ、個人開発
価値観：失敗を恐れず、知識だけでなく実践も重視する
目標：セキュリティに強いエンジニアになる
【質問】
2026年で一番成長したと思うことは何？ 2026年に海外駐在した？ 2027年に何を経験したか覚えてる？"""


def failure(message, code=1):
    print(message, file=sys.stderr)
    return code


def describe_status(status):
    if status in (401, 403):
        return "Adaptionの認証または権限を確認してください。"
    if status == 404:
        return "指定したモデルにアクセスできません。モデルID、公開範囲、利用権限を確認してください。"
    if status in (400, 422):
        return "Adaptionがリクエストを受け付けませんでした。推論用モデルIDと設定を確認してください。"
    if status == 429:
        return "Adaptionのレート制限に達しました。時間をおいて手動で再実行してください。"
    if status == 408:
        return "Adaptionへのリクエストがタイムアウトしました。"
    if status >= 500:
        return "Adaption側で一時的なエラーが発生しました。"
    return "Adaptionへのリクエストが失敗しました。"


def comparable_id(value):
    # The API accepts both spellings of a stack identifier.
    return value.replace("stack:", "stack/", 1) if value.startswith("stack:") else value


def main(argv=None):
    parser = argparse.ArgumentParser(description="Adaptionの指定モデルを単独で検証します。")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check-model", action="store_true", help="モデル一覧で指定IDを確認します。推論は行いません。")
    mode.add_argument("--live", action="store_true", help="架空の入力で実際の推論を1回だけ実行します。")
    parser.add_argument("--env-file", type=Path, help="設定を読む.env。環境変数が優先されます。")
    args = parser.parse_args(argv)

    try:
        import adaption
        from dotenv import dotenv_values
    except ImportError:
        return failure("api/requirements-adaption.txt の依存関係をインストールしてください。", 2)

    values = {}
    if args.env_file:
        if not args.env_file.is_file():
            return failure("指定された環境変数ファイルが見つかりません。", 2)
        try:
            values = dotenv_values(args.env_file, interpolate=False, encoding="utf-8-sig")
        except (OSError, UnicodeError):
            return failure("指定された環境変数ファイルを読み込めません。", 2)

    api_key = (os.environ.get("ADAPTION_API_KEY", values.get("ADAPTION_API_KEY")) or "").strip()
    model = (os.environ.get("ADAPTION_MODEL", values.get("ADAPTION_MODEL")) or "").strip()
    if not api_key or not model:
        return failure("ADAPTION_API_KEY と ADAPTION_MODEL を設定してください。", 2)

    try:
        with adaption.Adaption(
            api_key=api_key, base_url=ADAPTION_BASE_URL, timeout=60.0, max_retries=0
        ) as client:
            if args.check_model:
                available = {comparable_id(item.id) for item in client.models.list().data}
                if comparable_id(model) not in available:
                    return failure("対象IDはこのキーのモデル一覧にありません。推論用IDと利用権限を確認してください。")
                print("指定モデルをAdaptionのモデル一覧で確認しました。")
                return 0

            response = client.responses.create(**inference_options(
                model, INSTRUCTIONS,
                "まず話し方の参考となる日本語の一人称の会話例をfile_searchで探してください。\n" + SYNTHETIC_INPUT,
            ))
            try:
                answer = response_text(response)
            except ValueError:
                return failure("Adaptionの回答が空、または処理が完了していません。")
    except adaption.APITimeoutError:
        return failure("Adaptionへの通信がタイムアウトしました。")
    except adaption.APIConnectionError:
        return failure("Adaptionに接続できませんでした。")
    except adaption.APIStatusError as error:
        return failure(describe_status(error.status_code))
    except (adaption.APIError, AttributeError, TypeError, ValueError):
        return failure("Adaptionから検証できる応答を取得できませんでした。")

    print(answer.replace(api_key, "[REDACTED]"))
    searches = [item for item in response.output if item.type == "file_search_call" and item.status == "completed"]
    hits = sum(len(item.results or []) for item in searches)
    print(f"RAG: completed_searches={len(searches)}, returned_rows={hits}")
    if not hits:
        return failure("RAG検索から参考例を取得できませんでした。")
    return 0


if __name__ == "__main__":
    # SDK debug logs can contain the request or response body.
    logging.disable(logging.CRITICAL)
    raise SystemExit(main())
