// カテゴリ（市町村など）ごとの店舗一覧ページ。地図は JavaScript で描くので検索エンジンに中身が伝わらない。
// 店名と住所を静的なHTMLにして、「◯◯市 キャンペーン名 店」のような検索で見つかるようにする。
//
// 置き場所は地図のページからの相対で area/（一覧）と area/<カテゴリ>/（各カテゴリ）。

import type { Feature, ListItem } from '../build-data.ts';
import { type MetaOptions, breadcrumbData, collectionPageData, escapeHtml, headTags } from './meta.ts';

export const AREA_DIR = 'area';

/** map.config.json の areaPage。{category} と {count} を置き換える */
export interface AreaPageConfig {
  /** 各カテゴリのページの見出し（例: {category}で使える◯◯の加盟店一覧（{count}店）） */
  title: string;
  description?: string;
  /** 一覧ページの見出し */
  indexTitle: string;
  indexDescription?: string;
}

export interface AreaGroup {
  category: string;
  /** フォルダ名。パスに使えない文字を置き換えたもの */
  dir: string;
  /** onMap が false のものは位置がわからず、地図には出ていない */
  features: ListItem[];
}

interface PageContext {
  config: AreaPageConfig;
  /** 地図のタイトル */
  mapTitle: string;
  notice?: string;
  sourceLabel?: string;
  sourceUrl?: string;
  categoryLabel: string;
  builtAt: string;
  /** このページの公開URL。わからなければ canonical などを出さない */
  pageUrl?: string;
  /** OGP画像。地図と同じものを使う */
  image?: MetaOptions['image'];
}

/** カテゴリごとに分ける。順番はデータに出てきた順。カテゴリのない店は入れない */
export function groupByCategory(features: ListItem[]): AreaGroup[] {
  const groups = new Map<string, ListItem[]>();
  for (const f of features) {
    const category = f.properties.category?.trim();
    if (!category) continue;
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category)!.push(f);
  }
  return [...groups].map(([category, features]) => ({ category, dir: dirOf(category), features }));
}

/** パスの区切りになる文字と、「.」だけの名前を避ける */
export function dirOf(category: string): string {
  const dir = category.replace(/[/\\?#%]/g, '-');
  return /^\.+$/.test(dir) ? dir.replace(/\./g, '-') : dir;
}

/** 地図のページの公開URLから、一覧ページ（dir なし）か各カテゴリのページの公開URLを作る */
export function areaUrlOf(mapPageUrl: string | undefined, dir?: string): string | undefined {
  if (!mapPageUrl) return undefined;
  return new URL(`${AREA_DIR}/${dir ? encodeURIComponent(dir) + '/' : ''}`, mapPageUrl).href;
}

export function fillTemplate(template: string, { category = '', count }: { category?: string; count: number }): string {
  return template.replaceAll('{category}', category).replaceAll('{count}', count.toLocaleString('ja-JP'));
}

/**
 * 吹き出しと同じGoogleマップの検索URL。数千件並ぶページもあるので、日本語（ASCII以外）は %XX にせずそのまま書く。
 * ブラウザが開くときに変換するので、動きは変わらない
 */
export const googleMapsUrl = ({ name, address }: Feature['properties']) =>
  'https://www.google.com/maps/search/?api=1&query=' +
  encodeURIComponent(`${name} ${address ?? ''}`.trim()).replace(/(?:%[C-F][0-9A-F](?:%[89AB][0-9A-F])+)+/g, decodeURIComponent);

/** 地図のページで、一覧ページへのリンク（data-area-link）を見えるようにし、文言を入れる */
export function showAreaLinks(html: string, categoryLabel: string): string {
  return html
    .replace(/(<a [^>]*data-area-link[^>]*>)[^<]*(<\/a>)/g, (_, open, close) => open + escapeHtml(`${categoryLabel}別の一覧`) + close)
    .replace(/(data-area-link[^>]*?) hidden/g, '$1');
}

/** 各カテゴリのページ（area/<dir>/index.html）。groups を渡すと、ほかのカテゴリのページへのリンクを並べる */
/** 地図に出ていない店に添える一言 */
export const OFF_MAP_NOTE = '地図には未掲載（住所から位置を特定できませんでした）';

export function categoryPage(group: AreaGroup, ctx: PageContext, groups: AreaGroup[] = []): string {
  const vars = { category: group.category, count: group.features.length };
  const title = fillTemplate(ctx.config.title, vars);
  const description = ctx.config.description && fillTemplate(ctx.config.description, vars);
  const mapHref = '../../#' + new URLSearchParams({ cat: group.category }).toString();
  const items = group.features.map(({ properties: p, onMap }) => `      <li>
        <a class="name" href="${escapeHtml(googleMapsUrl(p))}" target="_blank" rel="noopener noreferrer">${escapeHtml(p.name)}</a>
        ${p.address ? `<span class="address">${escapeHtml(p.address)}</span>` : ''}
        ${onMap === false ? `<span class="off-map">${OFF_MAP_NOTE}</span>` : ''}
      </li>`);
  const offMap = group.features.filter((f) => f.onMap === false).length;
  return page({
    title, description, pageUrl: ctx.pageUrl, image: ctx.image,
    collection: ctx.pageUrl ? collectionPageData({
      title, description, pageUrl: ctx.pageUrl, about: group.category, count: group.features.length,
      dateModified: ctx.builtAt, sourceUrl: ctx.sourceUrl,
    }) : undefined,
    breadcrumb: [['../../', ctx.mapTitle], ['../', `${ctx.categoryLabel}別の一覧`], [null, group.category]],
    body: `    <h1>${escapeHtml(title)}</h1>
    ${description ? `<p>${escapeHtml(description)}</p>` : ''}
    <p><a class="button" href="${escapeHtml(mapHref)}">${escapeHtml(group.category)}の地図を見る</a></p>
    <p class="muted">店名を押すと、Googleマップで場所を調べられます。${offMap ? `住所から位置を特定できなかった${offMap.toLocaleString('ja-JP')}店は、地図には出ていません。` : ''}</p>
    <ul class="shops">
${items.join('\n')}
    </ul>
${otherAreas(group, groups, ctx.categoryLabel)}${footer(ctx)}`,
  });
}

/** ほかのカテゴリのページへのリンク。ページ同士をつないで、検索エンジンがたどりやすくする */
function otherAreas(current: AreaGroup, groups: AreaGroup[], categoryLabel: string): string {
  const others = groups.filter((g) => g.dir !== current.dir);
  if (!others.length) return '';
  const items = others.map((g) => `<li><a href="../${escapeHtml(encodeURIComponent(g.dir))}/">${escapeHtml(g.category)}</a></li>`);
  return `    <h2>ほかの${escapeHtml(categoryLabel)}</h2>
    <ul class="others">${items.join('')}</ul>
`;
}

/** 一覧ページ（area/index.html） */
export function indexPage(groups: AreaGroup[], ctx: PageContext): string {
  const count = groups.reduce((n, g) => n + g.features.length, 0);
  const title = fillTemplate(ctx.config.indexTitle, { count });
  const description = ctx.config.indexDescription && fillTemplate(ctx.config.indexDescription, { count });
  const items = groups.map((g) =>
    `      <li><a href="./${escapeHtml(encodeURIComponent(g.dir))}/">${escapeHtml(g.category)}</a><span class="count">${g.features.length.toLocaleString('ja-JP')}件</span></li>`);
  const pageUrl = ctx.pageUrl;
  return page({
    title, description, pageUrl, image: ctx.image,
    collection: pageUrl ? collectionPageData({
      title, description, pageUrl, count: groups.length, dateModified: ctx.builtAt, sourceUrl: ctx.sourceUrl,
      items: groups.map((g) => ({ name: g.category, url: new URL(`${encodeURIComponent(g.dir)}/`, pageUrl).href })),
    }) : undefined,
    breadcrumb: [['../', ctx.mapTitle], [null, title]],
    body: `    <h1>${escapeHtml(title)}</h1>
    ${description ? `<p>${escapeHtml(description)}</p>` : ''}
    <p><a class="button" href="../">地図を見る</a></p>
    <h2>${escapeHtml(ctx.categoryLabel)}から選ぶ</h2>
    <ul class="areas">
${items.join('\n')}
    </ul>
${footer(ctx)}`,
  });
}

function footer(ctx: PageContext): string {
  const source = ctx.sourceUrl
    ? `<a href="${escapeHtml(ctx.sourceUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(ctx.sourceLabel ?? ctx.sourceUrl)}</a>`
    : ctx.sourceLabel && escapeHtml(ctx.sourceLabel);
  return `    <footer>
      ${ctx.notice ? `<p>${escapeHtml(ctx.notice)}</p>` : ''}
      <dl>
        ${source ? `<div><dt>出典</dt><dd>${source}</dd></div>` : ''}
        <div><dt>データ作成日</dt><dd><time datetime="${escapeHtml(ctx.builtAt)}">${escapeHtml(ctx.builtAt)}</time></dd></div>
      </dl>
      <p><a href="https://crssrds.jp/" target="_blank" rel="noopener noreferrer">© crossroads inc.</a></p>
    </footer>`;
}

function page({ title, description, pageUrl, image, collection, breadcrumb, body }: {
  title: string; description?: string; pageUrl?: string; image?: MetaOptions['image'];
  /** 一覧の構造化データ（CollectionPage） */
  collection?: Record<string, unknown>;
  /** [リンク先（現在のページは null）, 表示名] */
  breadcrumb: [string | null, string][];
  body: string;
}): string {
  // 構造化データには絶対URLが要るので、公開URLがわかるときだけ出す
  const structuredData = pageUrl
    ? [breadcrumbData(breadcrumb.map(([href, name]) => ({ name, url: href ? new URL(href, pageUrl).href : undefined }))),
      ...(collection ? [collection] : [])]
    : undefined;
  const crumbs = breadcrumb.map(([href, label]) =>
    href ? `<li><a href="${escapeHtml(href)}">${escapeHtml(label)}</a></li>` : `<li aria-current="page">${escapeHtml(label)}</li>`);
  return `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    ${headTags({ title, description, pageUrl, image, structuredData })}
    <style>${STYLE}</style>
  </head>
  <body>
    <nav aria-label="パンくずリスト"><ol class="breadcrumb">${crumbs.join('')}</ol></nav>
${body}
  </body>
</html>
`;
}

// 地図のページ（src/styles.css）と同じ色を使う。404ページでも使う
export const STYLE = `
:root{--accent:#c2255c;--text:#212529;--muted:#6c757d;--border:#dee2e6}
body{margin:0 auto;padding:calc(16px + var(--notice-h,0px)) 16px 32px;max-width:720px;color:var(--text);background:#fff;font-family:system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif;line-height:1.6}
h1{font-size:1.4rem;line-height:1.4}
h2{font-size:1.1rem;margin-top:2em}
a{color:var(--accent)}
.muted,footer{color:var(--muted);font-size:.875rem}
.breadcrumb{display:flex;flex-wrap:wrap;gap:4px;margin:0;padding:0;list-style:none;font-size:.8125rem;color:var(--muted)}
.breadcrumb li+li::before{content:"›";margin-right:4px}
.button{display:inline-block;padding:10px 20px;border-radius:8px;background:var(--accent);color:#fff;font-weight:bold;text-decoration:none}
.shops,.areas{margin:0;padding:0;list-style:none;border-top:1px solid var(--border)}
.shops li{display:flex;flex-direction:column;padding:8px 0;border-bottom:1px solid var(--border)}
.shops .address{color:var(--muted);font-size:.875rem}
.shops .off-map{color:var(--muted);font-size:.75rem}
.areas li{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--border)}
.areas .count{color:var(--muted)}
.others{display:flex;flex-wrap:wrap;gap:8px 16px;margin:0;padding:0;list-style:none}
footer{margin-top:32px;padding-top:16px;border-top:1px solid var(--border)}
footer dl div{display:flex;gap:12px}
footer dt{flex:none;width:7em}
footer dd{margin:0}
footer a{color:inherit}
`.trim();
