import { Resolver } from 'node:dns/promises';
import { GOMO_WORDPRESS_ORIGIN, VITAL50_WORDPRESS_ORIGIN } from '../src/utils/wordpressSites.js';
import { get } from 'node:https';
import ipaddr from 'ipaddr.js';
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';

export const sites = [GOMO_WORDPRESS_ORIGIN, VITAL50_WORDPRESS_ORIGIN].map(origin => new URL(origin).hostname);
export type Article = { id: number; title: string; text: string; link: string; modified: string; missing: boolean };
const invalid = (): never => { throw new Error('Unvollständiger WordPress-Abruf'); };

export function plain(html: string) {
  if (typeof html !== 'string' || html.length > 200_000) invalid();
  const parts: string[] = [];
  function visit(node: DefaultTreeAdapterMap['node'], depth: number) {
    if (depth > 100) invalid();
    if ('value' in node && node.nodeName === '#text') parts.push(node.value);
    if (!('childNodes' in node)) return;
    if (/^(script|style|iframe|object|template|svg|math|noscript|form|canvas|head)$/.test(node.nodeName)) return;
    const block = /^(p|div|br|h[1-6]|li|tr|td|section|blockquote|hr)$/.test(node.nodeName);
    if (block) parts.push('\n');
    for (const child of node.childNodes) visit(child, depth + 1);
    if (block) parts.push('\n');
  }
  visit(parseFragment(html), 0);
  return parts.join('').replace(/[\x00-\x09\x0b-\x1f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/ +/g, ' ').replace(/ *\n[ \n]*/g, '\n').trim();
}

export function publicAddress(addresses: string[]) {
  if (!addresses.length || addresses.some(ip => !ipaddr.IPv4.isValid(ip) || ipaddr.parse(ip).range() !== 'unicast')) invalid();
  return addresses[0];
}

type Page = { total: string; pages: string; rows: unknown };
async function readPage(host: string, page: number, signal: AbortSignal): Promise<Page> {
  const resolver = new Resolver({ timeout: 3000, tries: 2 });
  const cancel = () => resolver.cancel();
  signal.throwIfAborted();
  signal.addEventListener('abort', cancel, { once: true });
  const ip = publicAddress(await resolver.resolve4(host).finally(() => signal.removeEventListener('abort', cancel)));
  // Connect directly to the checked IPv4 address. Keep TLS verification and Host on the allowlisted name.
  const path = '/wp-json/wp/v2/posts?per_page=10&page=' + page + '&orderby=id&order=asc&_fields=id,link,title,content,modified_gmt';
  return new Promise((resolve, reject) => {
    get({ hostname: ip, servername: host, headers: { Host: host, Accept: 'application/json' },
      path, agent: false, signal }, async response => {
      try {
        if (response.statusCode !== 200 || !/^application\/json(?:;|$)/i.test(response.headers['content-type'] || '')) invalid();
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of response) {
          size += chunk.length;
          if (size > 2_000_000) invalid();
          chunks.push(chunk);
        }
        if (!response.complete) invalid();
        resolve({ total: String(response.headers['x-wp-total']), pages: String(response.headers['x-wp-totalpages']),
          rows: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))) });
      } catch (error) { response.destroy(); reject(error); }
    }).on('error', reject);
  });
}

export async function collect(host: string, read = readPage) {
  if (!sites.includes(host)) invalid();
  const signal = AbortSignal.timeout(30_000);
  const articles: Article[] = [];
  let total = 0;
  for (let page = 1; ; page++) {
    const result = await read(host, page, signal);
    signal.throwIfAborted();
    if (page === 1) total = Number(result.total);
    const pages = Math.ceil(total / 10);
    if (!Number.isSafeInteger(total) || total < 0 || total > 100 || result.total !== String(total)
      || result.pages !== String(pages) || !Array.isArray(result.rows)
      || result.rows.length !== Math.min(10, total - articles.length)) return invalid();
    for (const row of result.rows) {
      const link = new URL(row.link);
      if (!Number.isSafeInteger(row.id) || row.id <= (articles.at(-1)?.id ?? 0)
        || link.origin !== 'https://' + host || link.username || link.password || link.href.length > 2048
        || row.content.protected !== false || typeof row.modified_gmt !== 'string'
        || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(row.modified_gmt)) invalid();
      articles.push({ id: row.id, title: plain(row.title.rendered), text: plain(row.content.rendered),
        link: link.href, modified: row.modified_gmt + 'Z', missing: false });
    }
    if (page >= pages) return articles;
  }
}
