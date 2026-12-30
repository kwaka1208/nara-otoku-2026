// キャンペーンなどの終了後に、画面の上部に出す帯。
// 公開後にビルドし直さなくても出るように、開いた時刻をブラウザで判定する。
// 終了前のHTMLを読んだ検索エンジンやAIが「終了した」と受け取らないよう、文言は要素として置かず、スクリプトが表示のときに作る。

/** map.config.json の endNotice */
export interface EndNoticeConfig {
  /** この日時以降に開くと帯を出す。時差まで書く（例: 2027-02-15T00:00:00+09:00） */
  from: string;
  message: string;
}

const STYLE = '.end-notice{position:fixed;top:0;left:0;right:0;z-index:3;margin:0;'
  + 'padding:max(10px,env(safe-area-inset-top)) 16px 10px;background:#212529;color:#fff;'
  + 'font-size:14px;font-weight:600;line-height:1.5;text-align:center;text-wrap:balance;word-break:auto-phrase}';

/** 帯を出す <style> と <script>。帯の高さは --notice-h に入れるので、ページ側はその分だけ中身を下げる */
export function endNoticeHtml({ from, message }: EndNoticeConfig): string {
  const time = Date.parse(from);
  // 時差がないと、見る人の端末の時間帯によって出る時刻が変わってしまう
  if (Number.isNaN(time) || !/T.*(Z|[+-]\d{2}:\d{2})$/.test(from)) {
    throw new Error(`endNotice.from は時差つきの日時で書いてください（例: 2027-02-15T00:00:00+09:00）: ${from}`);
  }
  if (!message) throw new Error('endNotice.message がありません');
  const text = JSON.stringify(message).replace(/</g, '\\u003c');
  return `<style>${STYLE}</style>
    <script>
      (() => {
        const show = () => {
          if (Date.now() < ${time} || document.querySelector('.end-notice')) return;
          const p = document.createElement('p');
          p.className = 'end-notice';
          p.setAttribute('role', 'status');
          p.textContent = ${text};
          document.body.prepend(p);
          const setHeight = () => document.documentElement.style.setProperty('--notice-h', p.offsetHeight + 'px');
          setHeight();
          new ResizeObserver(setHeight).observe(p);
        };
        show();
        // 開いたままのタブに戻ってきたときも判定する
        document.addEventListener('visibilitychange', show);
      })();
    </script>`;
}

/** ページの <body> の先頭に入れる。設定がなければ何もしない */
export function injectEndNotice(html: string, config: EndNoticeConfig | undefined): string {
  if (!config) return html;
  if (!html.includes('<body>')) throw new Error('HTML に <body> がありません');
  return html.replace('<body>', () => `<body>\n    ${endNoticeHtml(config)}`);
}
