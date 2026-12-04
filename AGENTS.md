# TARGET SUM の作業手順

## チェックポイント

ユーザーが「チェックポイントを保存 <版>」と指示したときに実行する。版名には小文字の英数字を使え、区切りにハイフンとピリオドを使える。

- 作業中の worktree で差分と新規ファイルを確認する。既存の追跡ファイルは作業ファイルの内容を保存する。保存対象の新規ファイルは `--include <パス>` で指定する。秘密情報や対象外の追跡ファイルの変更は `--exclude <パス>` で除外する。
- ユーザーが伝えたプロジェクト関連の指示を発言単位で時系列に並べ、原文を `messages` の文字列配列にする。再開時に必要な仕様、判断、未決事項を `summary` にまとめる。以前のチェックポイントから再開した場合は、保存済みの原文に再開後の指示を追記する。秘密情報や参照できない過去の会話がある場合は、その範囲だけを `omitted` に記録する。
- Git の `origin` が `kwsmy/target-sum-puzzle` を指し、書き込み先が非公開であることを `gh repo view kwsmy/target-sum-puzzle --json isPrivate` で確認する。保存前に `git fetch --no-tags origin 'refs/tags/checkpoint/*:refs/tags/checkpoint/*'` で既存タグを確認する。
- JSON を標準入力で渡し、`node scripts/checkpoint.mjs save <版> [--include <パス>] [--exclude <パス>]` を実行する。GitHub のメールアドレス保護が有効な場合は、Git のコミット作者とタグ作成者にアカウントの noreply アドレスを使う。
- `git push origin refs/tags/checkpoint/<版>` でタグだけを送る。書き込みが失敗した場合は、ローカルタグと未送信であることを報告し、再試行時はそのタグを使う。保存結果にはタグ名、コミット SHA、除外した範囲を含める。

「チェックポイント一覧」はタグ取得後に `node scripts/checkpoint.mjs list` を実行する。「<版> に切り替え」はタグ取得後に `node scripts/checkpoint.mjs restore <版>` を実行する。出力された別 worktree のパス、指示の原文、要約を読み込み、以降の作業をその worktree で進める。復元したコードにスクリプトが存在しない場合も、作業ディレクトリを復元先にした上で、元のチェックアウトにあるスクリプトを絶対パスで実行できる。

## サイトへの配信

「<版> をサイトに追加」と指示された場合は、配信するコミットを確定し、`releases.json` の先頭に版名と SHA を追加する。チェックポイントを配信する場合は `git rev-parse 'refs/tags/checkpoint/<版>^{commit}'` で SHA を取得する。同名の登録済み版は固定する。配信対象は各コミットの `dist/` にある公開用ファイルに限定する。

レジストリを GitHub に保存し、`node scripts/package-site.mjs <新規の出力パス>` で配信用ディレクトリを作る。Sites ソース側でも再生成できるよう、配信用コミットから登録したゲームのコミットを参照できる形で同期する。注釈付きタグは非公開 GitHub に保管する。

非公開 Sites への配置には、パッケージ化したディレクトリを `dist/` として含め、既存の `.openai/hosting.json` を添付する。GitHub Pages 用のファイルは `node scripts/build-pages.mjs <新規の出力パス>` で生成し、`.nojekyll` を含む出力ディレクトリの中身を `gh-pages` ブランチのルートに配置できる。
