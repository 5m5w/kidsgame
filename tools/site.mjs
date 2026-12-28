// 做出要放上網站的檔案：node tools/site.mjs [輸出資料夾，預設 _site]
// 只放網站首頁和遊戲，其他（測試、工具、CLAUDE.md）不放。
// 每一頁加上 noindex，請搜尋引擎不要收錄。正式公開時加 --public 就不加。
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2), open = args.includes('--public');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, args.find(a => !a.startsWith('--')) || '_site');
if (!out.startsWith(root + '/_site')) throw new Error('輸出資料夾要用 _site 開頭，避免刪錯東西');

rmSync(out, { recursive: true, force: true });
mkdirSync(resolve(out, 'games'), { recursive: true });
const games = readdirSync(resolve(root, 'games')).filter(f => f.endsWith('.html'));
const charset = '<meta charset="utf-8">';
for (const f of ['index.html', ...games.map(g => 'games/' + g)]) {
  if (open) { cpSync(resolve(root, f), resolve(out, f)); continue; }
  const html = readFileSync(resolve(root, f), 'utf8');
  if (!html.includes(charset)) throw new Error(`${f} 找不到 ${charset}，沒辦法加 noindex`);
  writeFileSync(resolve(out, f), html.replace(charset, charset + '\n<meta name="robots" content="noindex">'));
}
console.log(`✓ ${games.length} 款遊戲和首頁放進 ${out}${open ? '' : '（已加 noindex）'}`);
