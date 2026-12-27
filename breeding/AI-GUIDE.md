# 配合手帳をAIから更新するための契約
この説明と一般の配合表は公開できますが、ユーザーの個人記録とトークンを公開してはいけません。

## 接続先・認証
- Repository: `almondusagi/atto-tracker-data`（必ず private）
- Branch: `main`
- File: `breeding.json`
- Base URL: `https://api.github.com`
- HTTP header: `Authorization: Bearer <安全に登録したトークン>`, `Accept: application/vnd.github+json`
- 正規のカスタムコネクタまたはGitHubツールを使います。トークンはチャット・ファイル・ログに出さず、安全な認証欄から登録します。
- 最初に `GET /repos/almondusagi/atto-tracker-data`。応答の `private:true` と `full_name:almondusagi/atto-tracker-data`、`default_branch:main` を確認できなければ中止します。

## 読み取り → 変更 → 保存 → 検証
1. `GET /repos/almondusagi/atto-tracker-data/contents/breeding.json?ref=main` を実行。返却された `content` をUTF-8 JSONにbase64復号し、 `sha` を保持する。
2. JSONのスキーマを確認。画面操作と同じ計算は公開ページの `data.json`（一般配合ノード・出典）、`calc.mjs`の `calculate({...catalog,...base},state)`、`progress`、`rowProgress`、`historyOverview` を使う。個人記録を推測で補完しない。
3. 本人の明示した変更のみ反映する。未指定フィールド・キーをそのまま残す。保持すべき個人初期値は `base` にあり、現在の追記・修正は `state` にある。
4. 再度リポジトリの非公開を確認。 `PUT /repos/almondusagi/atto-tracker-data/contents/breeding.json` のJSON本文は `{"message":"Update breeding progress","content":"<UTF-8 JSON全体のbase64>","branch":"main","sha":"<取得時のsha>"}`。既存ファイルを更新する場合SHA必須。404は未初期化として報告し、ユーザーの移行記録を空で作らない。409/422が返ったら競合。古いJSONで独断上書きせず、最新を取得して必要な変更だけを再確認する。
5. PUT成功後、GETで返ったSHAと記録全体（特に変更対象・件数）を読み戻して確認し、成功を伝える。読込・保存・確認失敗時は成功と言わない。
6. ユーザーはブラウザで「更新」を押すとAIの変更を反映できる。

## スキーマ v2
```text
{
  format: "dqm4-breeding",
  version: 2,
  base: {
    targets: {<モンスター名>: <0～9999の整数>},
    done: {<モンスター名>: <0～9999の整数>},
    available: {<モンスター名>: <0～9999の整数>},
    stock: {<モンスター名>: <0～9999の整数>},
    reported: [{date, name, summary, detail}],
    unknownCounts: [<モンスター名>],
    notes: <文字列>
  },
  state: {
    checks: {<モンスター名>: <0～9999の整数>},
    stock: {<モンスター名>: <0～9999の整数>},
    history: {<モンスター名>: <0～9999の整数>},
    goals: {<モンスター名>: <0～9999の整数>}
  }
}
```
- `base.targets` は初期目標、`base.done` は移行時点以前に作成済みだった累計、`base.available`・`base.stock`は初期在庫情報、`base.reported` は従来の記録（履歴）、`unknownCounts` は正確な数量が未確認の対象。この初期情報を既定で変更しない。
- `state.checks` は今回分の確保・作成済み累計。追加の1体は既存数に+1する。配合で使い終わっても取り消さない。正確な保有数とは異なる。
- `state.stock` は計画開始時の手持ち設定値。以前の作成累計ではない。
- `state.history` は過去の作成数を修正する場合の上書き値（増分ではない）。
- `state.goals` は目標総作成数の上書き値（増分ではない）。同じ対象の追加依頼は現在目標を参照してから合計を変更する。
- 一般素材の系統・ランク条件も配合表の登録済みキーのまま扱う。未知の名前や規定範囲外の数は拒否。
- 変更対象以外のフィールドと履歴は削除しない。私的な内容を公開ソースにコミットしない。
