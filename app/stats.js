// 위키의 페이지·섹션·미작성 항목·연결된 단어 수를 세어 wiki/stats.md 에 날짜별로 기록한다
// 사용: node app/stats.js          (오늘 날짜로 기록, 같은 날은 덮어쓴다. 최신화 스킬이 마지막에 실행)
//       node app/stats.js --print  (기록하지 않고 지금 수치만 보기)
// 홈 화면과 숫자가 어긋나지 않도록, 앱 화면 코드(app/public)를 jsdom 에서 그대로 돌려 센다
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WIKI = path.join(ROOT, 'wiki');
const PUBLIC = path.join(__dirname, 'public');
const STATS = path.join(WIKI, 'stats.md');
const KEYS = ['pages', 'sections', 'todos', 'links'];

const HEAD = `# 통계 기록

「유찬위키 최신화」가 끝날 때마다 \`app/stats.js\` 가 기록합니다. 앱의 「📊 통계」 화면이 이 표를 읽습니다.

| 날짜 | 페이지 | 섹션 | 미작성 항목 | 연결된 단어 |
| --- | --- | --- | --- | --- |
`;

function readWiki() {
  const readDir = (dir) => {
    const out = {};
    for (const f of fs.readdirSync(dir)) if (f.endsWith('.md')) out[f.slice(0, -3)] = fs.readFileSync(path.join(dir, f), 'utf8');
    return out;
  };
  const readJson = (f) => JSON.parse(fs.readFileSync(path.join(WIKI, f), 'utf8'));
  return { toc: readJson('toc.json'), links: readJson('links.json'), pages: readDir(path.join(WIKI, 'pages')), tasks: readDir(path.join(WIKI, 'tasks')) };
}

// data(/api/wiki 와 같은 모양)로 홈 화면을 그려서 거기 적힌 숫자를 읽는다
async function countWiki(data) {
  const { JSDOM, VirtualConsole } = require('jsdom');
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => errors.push(e));
  const html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
  const { window } = new JSDOM(html, { url: 'http://localhost/', runScripts: 'outside-only', virtualConsole });
  window.WIKI_STATIC = true;
  window.fetch = async () => ({ ok: true, json: async () => data });
  window.eval(fs.readFileSync(path.join(ROOT, 'node_modules', 'markdown-it', 'dist', 'markdown-it.min.js'), 'utf8'));
  window.eval(fs.readFileSync(path.join(PUBLIC, 'app.js'), 'utf8'));
  const stat = (key) => window.document.querySelector(`[data-stat="${key}"] b`);
  for (let i = 0; i < 600 && !stat('links') && !errors.length; i++) await new Promise((r) => setTimeout(r, 100));
  if (!stat('links')) throw new Error('홈 화면에서 수치를 읽지 못했습니다' + (errors.length ? ': ' + errors[0].message : ''));
  const out = Object.fromEntries(KEYS.map((k) => [k, Number(stat(k).textContent)]));
  window.close();
  return out;
}

// date(YYYY-MM-DD) 줄을 넣거나 바꾼 표를 저장한다
function record(date, counts) {
  const rows = new Map();
  if (fs.existsSync(STATS)) {
    for (const line of fs.readFileSync(STATS, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\|\s*(\d{4}-\d{2}-\d{2})\s*\|/);
      if (m) rows.set(m[1], line);
    }
  }
  rows.set(date, `| ${[date, ...KEYS.map((k) => counts[k])].join(' | ')} |`);
  fs.writeFileSync(STATS, HEAD + [...rows.keys()].sort().map((d) => rows.get(d)).join('\n') + '\n', 'utf8');
}

module.exports = { countWiki, record };

if (require.main === module) {
  (async () => {
    const counts = await countWiki(readWiki());
    const line = `페이지 ${counts.pages} · 섹션 ${counts.sections} · 미작성 항목 ${counts.todos} · 연결된 단어 ${counts.links}`;
    if (process.argv.includes('--print')) return console.log(line);
    const now = new Date();
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    record(date, counts);
    console.log(`${date} 기록: ${line}`);
  })().catch((e) => { console.error(e.message); process.exit(1); });
}
