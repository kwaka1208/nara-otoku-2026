import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { endNoticeHtml, injectEndNotice } from '../scripts/lib/end-notice';

const config = { from: '2027-02-15T00:00:00+09:00', message: '終了しました' };

describe('endNoticeHtml', () => {
  it('日本時間の指定を、端末の時間帯によらない時刻にする', () => {
    expect(endNoticeHtml(config)).toContain(`Date.now() < ${Date.UTC(2027, 1, 14, 15)}`);
  });

  it('文言に </script> があっても閉じない', () => {
    const html = endNoticeHtml({ ...config, message: '</script><b>' });
    expect(html.match(/<\/script>/g)).toHaveLength(1);
  });

  it('時差のない日時や読めない日時、空の文言はエラーにする', () => {
    for (const from of ['2027-02-15', '2027-02-15T00:00:00', 'あした+09:00']) {
      expect(() => endNoticeHtml({ ...config, from })).toThrow('時差つき');
    }
    expect(() => endNoticeHtml({ ...config, message: '' })).toThrow('message');
  });
});

describe('injectEndNotice', () => {
  it('<body> の先頭に入れ、設定がなければ変えない', () => {
    const html = '<body><h1>地図</h1></body>';
    expect(injectEndNotice(html, config)).toMatch(/^<body>\s*<style>[\s\S]*<\/script><h1>地図<\/h1><\/body>$/);
    expect(injectEndNotice(html, undefined)).toBe(html);
  });
});

it('ならならお得キャンペーンの地図は、日本時間の2027年2月15日0時から帯を出す', () => {
  const { endNotice } = JSON.parse(readFileSync('maps/nara-otoku-2026/map.config.json', 'utf8'));
  expect(new Date(endNotice.from).toISOString()).toBe('2027-02-14T15:00:00.000Z');
});
