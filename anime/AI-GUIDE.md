アニメ手帳GitHub連携の指示

GitHubの非公開レポジトリ almondusagi/atto-tracker-data の main ブランチにある anime.json を、唯一の共有アニメ記録として管理してください。
認証はGitHub APIのBearer fine-grained personal access token。専用データリポジトリのみ許可、Contents Read and write、Metadata Read-only。
トークンは安全なコネクタ/入力フォームで取得し、会話・ソースコード・メモ・URLに掲載しないでください。

1. GET https://api.github.com/repos/almondusagi/atto-tracker-data
   レスポンス private:true、full_name一致、default_branch:main を確認。満たさなければ処理しない。
2. GET https://api.github.com/repos/almondusagi/atto-tracker-data/contents/anime.json?ref=main
   JSONのcontentをBase64デコードしUTF-8で読み、shaを保存。
3. ファイル形式 {version:1, exported_at:ISO日時, records:[...] }。
   各記録のフィールド:
   id(string、一意、UUID等), title, season, year(number/null), episodes(number/null),
   status(unknown/unsure/unwatched/watching/watched/dropped/planned),
   rating(整数1～10/null), review(string), synopsis(string), source_url(HTTPSまたは空),
   pending(0/1), ask_count(整数), asked_at(ISO日時/null),
   created_at(ISO日時), updated_at(ISO日時)。
   title＋seasonのNFKC・空白圧縮・前後trim・小文字化で一意比較。
   本人未確認の作品を勝手に視聴済みにしない。シーズン別・クール別管理。
   星評価やレビューは未指定時には元の値を保持。明確な未評価指示はrating:null。
   synopsisはシーズンの序盤設定のみ。結論・重大な展開は絶対に含めない。
   再質問時は同一IDを使い、未回答だけpending:1、ask_count加算。回答済みを戻さない。
   既存記録のID, created_at, 他の未指定項目を維持し、変更したレコードのみupdated_atを更新。
   変更ファイルはanime.jsonだけ、他のファイルや設定は変更しない。
4. GETで取得したshaを必ず使う。JSON全体をUTF-8でBase64エンコード。
   PUT https://api.github.com/repos/almondusagi/atto-tracker-data/contents/anime.json
   body: {"message":"Update anime log","content":"<Base64>","sha":"<GETのsha>","branch":"main"}。
   GitHubツール経由でも同じSHA条件を使う。古いSHA・競合・409/422時は無条件の上書き禁止。
   もう一度GETして変更内容と本人の指示を確認し、必要な変更だけ適用。
5. 保存直後、再GETしshaと対象の記録・件数を照合。検証できた場合のみ保存完了と伝える。
   読み取りに失敗、公開状態、権限エラー等の場合はユーザーに伝え、勝手に公開・権限変更しない。

ブラウザの「更新」を押すと最新GitHub状態を表示できます。
