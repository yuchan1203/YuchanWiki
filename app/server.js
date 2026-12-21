// 유찬위키 로컬 서버: wiki/ 폴더의 Markdown 파일을 읽고 쓰는 작은 HTTP 서버
const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const WIKI = path.join(ROOT, 'wiki');
const PAGES = path.join(WIKI, 'pages');
const TASKS = path.join(WIKI, 'tasks'); // 정리과제 (일차별 키워드 목록)
const IMAGES = path.join(WIKI, 'images');
const TOC = path.join(WIKI, 'toc.json');
const LINKS = path.join(WIKI, 'links.json');
const SETTINGS = path.join(WIKI, 'settings.json'); // 최신화 스킬이 읽는 설정값
const STATS = path.join(WIKI, 'stats.md'); // 날짜별 수치 기록 (app/stats.js 가 쓴다)
const PUBLIC = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT) || 4567;

for (const d of [WIKI, PAGES, TASKS, IMAGES]) fs.mkdirSync(d, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

// ---------- 파일 읽기/쓰기 ----------
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

// 최신화 스킬이 참고하는 설정값. 파일에 없거나 잘못된 값은 기본값으로 채운다
const SETTING_DEFAULTS = {
  maxPagesPerGroup: 7,           // 한 소분류에 둘 최대 페이지 수
  maxGroupsPerCategory: 9,       // 한 대분류에 둘 최대 소분류 수
  maxLinesPerPage: 100,          // 한 페이지에 들어갈 최대 줄 수
  maxNameWords: 2,               // 소분류·새 페이지 이름의 최대 단어 수
  allowMiddleDot: false,         // 이름에 · 기호 허용
  allowSubheadingNumbers: false, // 소제목 앞 번호(1. 2.) 허용
  askBeforeStructureChange: false, // 구조를 바꾸기 전에 사용자에게 묻기
};
const SETTING_RANGE = { maxPagesPerGroup: [2, 30], maxGroupsPerCategory: [2, 30], maxLinesPerPage: [30, 2000], maxNameWords: [1, 8] };

function cleanSettings(input) {
  const out = {};
  for (const [k, def] of Object.entries(SETTING_DEFAULTS)) {
    const v = input && input[k];
    if (typeof def === 'boolean') out[k] = typeof v === 'boolean' ? v : def;
    else {
      const [lo, hi] = SETTING_RANGE[k];
      const n = Math.round(Number(v));
      out[k] = Number.isFinite(n) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, n)) : def;
    }
  }
  return out;
}

const readSettings = () => cleanSettings(readJson(SETTINGS, {}));

// 페이지 파일명(슬러그): 윈도우에서 못 쓰는 문자만 바꾼다
function toSlug(title) {
  return title.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();
}

function pageFile(slug, kind = 'page') {
  const dir = kind === 'task' ? TASKS : PAGES;
  const file = path.join(dir, slug + '.md');
  if (path.dirname(file) !== dir) throw new Error('잘못된 페이지 이름');
  return file;
}

function readDir(dir) {
  const out = {};
  for (const f of fs.readdirSync(dir)) {
    if (f.endsWith('.md')) out[f.slice(0, -3)] = fs.readFileSync(path.join(dir, f), 'utf8');
  }
  return out;
}

function loadAll() {
  const toc = readJson(TOC, []);
  const links = readJson(LINKS, { aliases: {}, exclude: [] });
  const stats = fs.existsSync(STATS) ? fs.readFileSync(STATS, 'utf8') : '';
  return { toc, links, pages: readDir(PAGES), tasks: readDir(TASKS), stats };
}

// ---------- 변경 알림 (외부에서 파일을 고치면 앱이 다시 불러오도록) ----------
const clients = new Set();
let notifyTimer = null;
let suppressUntil = 0;
function notifyChange() {
  if (Date.now() < suppressUntil) return;
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(() => {
    for (const res of clients) res.write('data: changed\n\n');
  }, 300);
}
try { fs.watch(WIKI, { recursive: true }, notifyChange); } catch { /* 감시 실패해도 앱은 동작 */ }

// ---------- HTTP ----------
function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req, limit = 30 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('너무 큰 요청')); req.destroy(); }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function serveFile(res, base, rel) {
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base)) return send(res, 403, { error: 'forbidden' });
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, { error: 'not found' });
    send(res, 200, data, MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
  });
}

// 저장할 때 서버가 일으킨 파일 변경은 알림에서 뺀다
function quietWrite(fn) {
  suppressUntil = Date.now() + 1000;
  fn();
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const p = decodeURIComponent(url.pathname);

    if (p === '/api/wiki' && req.method === 'GET') return send(res, 200, loadAll());

    // 최신화 스킬 설정값 (wiki/settings.json)
    if (p === '/api/settings' && req.method === 'GET') return send(res, 200, { values: readSettings(), defaults: SETTING_DEFAULTS });
    if (p === '/api/settings' && req.method === 'PUT') {
      const values = cleanSettings(JSON.parse((await readBody(req)).toString('utf8')));
      quietWrite(() => writeJson(SETTINGS, {
        _설명: '유찬위키 최신화 스킬이 읽는 설정값입니다. 앱의 설정 화면에서 바꿀 수 있습니다.',
        ...values,
      }));
      return send(res, 200, { ok: true, values });
    }

    if (p === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write('retry: 2000\n\n');
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }

    // 페이지·정리과제 저장 (?kind=task 면 정리과제)
    if (p.startsWith('/api/page/') && req.method === 'PUT') {
      const slug = p.slice('/api/page/'.length);
      const { content } = JSON.parse((await readBody(req)).toString('utf8'));
      const file = pageFile(slug, url.searchParams.get('kind') === 'task' ? 'task' : 'page');
      if (!fs.existsSync(file)) return send(res, 404, { error: '페이지가 없습니다' });
      quietWrite(() => fs.writeFileSync(file, content.replace(/\r\n/g, '\n'), 'utf8'));
      return send(res, 200, { ok: true });
    }

    // 새 페이지 만들기
    if (p === '/api/page' && req.method === 'POST') {
      const { title, category, group } = JSON.parse((await readBody(req)).toString('utf8'));
      if (!title || !title.trim()) return send(res, 400, { error: '제목을 입력하세요' });
      const slug = toSlug(title);
      const file = pageFile(slug);
      if (fs.existsSync(file)) return send(res, 409, { error: '같은 이름의 페이지가 이미 있습니다' });
      const toc = readJson(TOC, []);
      const cat = toc.find((c) => c.category === category);
      const grp = cat && cat.groups.find((g) => g.name === group);
      if (!grp) return send(res, 400, { error: '분류를 찾을 수 없습니다' });
      quietWrite(() => {
        fs.writeFileSync(file, `---\ntitle: ${title.trim()}\nicon: \n---\n\n# 새 섹션\n\n`, 'utf8');
        grp.pages.push(slug);
        writeJson(TOC, toc);
      });
      return send(res, 200, { ok: true, slug });
    }

    // 새 정리과제 만들기
    if (p === '/api/task' && req.method === 'POST') {
      const { title } = JSON.parse((await readBody(req)).toString('utf8'));
      if (!title || !title.trim()) return send(res, 400, { error: '이름을 입력하세요' });
      const slug = toSlug(title);
      const file = pageFile(slug, 'task');
      if (fs.existsSync(file)) return send(res, 409, { error: '같은 이름의 정리과제가 이미 있습니다' });
      const order = Object.keys(readDir(TASKS)).length + 1;
      quietWrite(() => fs.writeFileSync(file, `---\ntitle: ${title.trim()}\nicon: \norder: ${order}\n---\n# 1일차\n`, 'utf8'));
      return send(res, 200, { ok: true, slug });
    }

    // 이미지 붙여넣기 업로드
    if (p === '/api/image' && req.method === 'POST') {
      const slug = url.searchParams.get('page') || 'image';
      const ext = (url.searchParams.get('ext') || 'png').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'png';
      const data = await readBody(req);
      const name = `${toSlug(slug).replace(/\s+/g, '_')}-${Date.now()}.${ext}`;
      quietWrite(() => fs.writeFileSync(path.join(IMAGES, name), data));
      return send(res, 200, { ok: true, path: `../images/${name}` });
    }

    if (p.startsWith('/images/')) return serveFile(res, IMAGES, p.slice('/images/'.length));
    if (p === '/vendor/markdown-it.min.js') {
      return serveFile(res, path.join(ROOT, 'node_modules', 'markdown-it', 'dist'), 'markdown-it.min.js');
    }
    if (p === '/vendor/highlight.min.js') {
      return serveFile(res, path.join(ROOT, 'node_modules', '@highlightjs', 'cdn-assets'), 'highlight.min.js');
    }
    if (p === '/vendor/highlight-http.min.js') {
      return serveFile(res, path.join(ROOT, 'node_modules', '@highlightjs', 'cdn-assets', 'languages'), 'http.min.js');
    }
    if (p === '/' || p === '/index.html') return serveFile(res, PUBLIC, 'index.html');
    return serveFile(res, PUBLIC, p.slice(1));
  } catch (e) {
    send(res, 500, { error: String(e.message || e) });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  const url = `http://localhost:${PORT}`;
  console.log(`유찬위키 실행 중: ${url}  (종료: Ctrl+C)`);
  if (process.argv.includes('--open')) exec(`start "" "${url}"`);
});
// 창 없이 실행했을 때(--auto-exit)는 끌 창이 없으므로, 열린 위키 화면이 5분 동안 없으면 스스로 끈다
if (process.argv.includes('--auto-exit')) {
  const idleLimit = Number(process.env.IDLE_MS) || 5 * 60 * 1000;
  let lastSeen = Date.now();
  server.on('request', () => { lastSeen = Date.now(); });
  setInterval(() => {
    if (clients.size) lastSeen = Date.now();
    else if (Date.now() - lastSeen > idleLimit) process.exit(0);
  }, Math.min(10000, idleLimit));
}

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.log(`이미 실행 중입니다: http://localhost:${PORT}`);
    if (process.argv.includes('--open')) exec(`start "" "http://localhost:${PORT}"`);
    setTimeout(() => process.exit(0), 500);
  } else throw e;
});
