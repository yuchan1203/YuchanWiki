// 읽기 전용 사이트를 site/ 폴더로 내보낸다 (GitHub Pages 배포용)
// 사용: node app/export.js
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WIKI = path.join(ROOT, 'wiki');
const PUBLIC = path.join(__dirname, 'public');
const OUT = path.join(ROOT, 'site');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'vendor'), { recursive: true });

// 위키 내용을 파일 하나로 묶는다 (/api/wiki 응답과 같은 모양)
const readDir = (dir) => {
  const out = {};
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir)) {
    if (f.endsWith('.md')) out[f.slice(0, -3)] = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n');
  }
  return out;
};
const pages = readDir(path.join(WIKI, 'pages'));
const tasks = readDir(path.join(WIKI, 'tasks')); // 정리과제
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const data = {
  toc: readJson(path.join(WIKI, 'toc.json'), []),
  links: readJson(path.join(WIKI, 'links.json'), { aliases: {}, exclude: [] }),
  pages,
  tasks,
  stats: fs.existsSync(path.join(WIKI, 'stats.md')) ? fs.readFileSync(path.join(WIKI, 'stats.md'), 'utf8') : '', // 통계 화면
  builtAt: new Date().toISOString(),
};
fs.writeFileSync(path.join(OUT, 'wiki.json'), JSON.stringify(data), 'utf8');

// 앱 파일 복사. index.html 에는 읽기 전용 표시와 검색엔진 비노출 설정을 넣는다
for (const f of fs.readdirSync(PUBLIC)) {
  if (f === 'index.html') continue;
  fs.copyFileSync(path.join(PUBLIC, f), path.join(OUT, f));
}
const html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8')
  .replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  <meta name="robots" content="noindex, nofollow">')
  .replace('<script src="vendor/markdown-it.min.js"></script>', '<script>window.WIKI_STATIC = true;</script>\n  <script src="vendor/markdown-it.min.js"></script>');
if (!html.includes('WIKI_STATIC')) throw new Error('index.html 에서 스크립트 위치를 찾지 못했습니다');
fs.writeFileSync(path.join(OUT, 'index.html'), html, 'utf8');
fs.copyFileSync(path.join(ROOT, 'node_modules', 'markdown-it', 'dist', 'markdown-it.min.js'), path.join(OUT, 'vendor', 'markdown-it.min.js'));
fs.copyFileSync(path.join(ROOT, 'node_modules', '@highlightjs', 'cdn-assets', 'highlight.min.js'), path.join(OUT, 'vendor', 'highlight.min.js'));
fs.copyFileSync(path.join(ROOT, 'node_modules', '@highlightjs', 'cdn-assets', 'languages', 'http.min.js'), path.join(OUT, 'vendor', 'highlight-http.min.js'));
fs.cpSync(path.join(WIKI, 'images'), path.join(OUT, 'images'), { recursive: true });
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

console.log(`site/ 에 ${Object.keys(pages).length}개 페이지를 내보냈습니다.`);
