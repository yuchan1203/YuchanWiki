// 노션 정리과제 원본(raw-tasks/*.txt)을 wiki/tasks/*.md 로 바꾼다 (한 번만 쓰는 이전용 스크립트)
// 사용: node _migration/convert-tasks.js [--force]
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const RAW = path.join(__dirname, 'raw-tasks');
const PAGES = path.join(ROOT, 'wiki', 'pages');
const OUT = path.join(ROOT, 'wiki', 'tasks');

// 노션 사이드바 순서
const ORDER = [
  '408438ea171f80cbb0fefa5d33163154', // 2D 정리과제
  '408438ea171f8040af58fc7c8840f9bc', // 3D 정리과제
  '408438ea171f80468856feb8b628c411', // 정보처리기사 정리과제
  '42c438ea171f80708918cd10d5dc16ef', // 하네스 엔지니어링 정리과제
  '42c438ea171f8050af36fa2630f6db4f', // 개인
];

fs.mkdirSync(OUT, { recursive: true });
if (fs.readdirSync(OUT).some((f) => f.endsWith('.md')) && !process.argv.includes('--force')) {
  console.error('wiki/tasks 에 이미 파일이 있습니다. 덮어쓰려면 --force');
  process.exit(1);
}

// 노션 페이지 ID -> 위키 slug, 그리고 페이지별 섹션(# 제목)과 소제목(### -> 속한 # 제목)
const idToSlug = {};
const sections = {};
for (const f of fs.readdirSync(PAGES)) {
  if (!f.endsWith('.md')) continue;
  const slug = f.slice(0, -3);
  const text = fs.readFileSync(path.join(PAGES, f), 'utf8').replace(/\r\n/g, '\n');
  const id = (text.match(/^notion:\s*([0-9a-f]{32})/m) || [])[1];
  if (id) idToSlug[id] = slug;
  const h1 = new Set();
  const sub = {};
  let cur = null;
  let fence = false;
  for (const line of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence) continue;
    let m = line.match(/^#\s+(.+?)\s*#*\s*$/);
    if (m) { cur = m[1].trim(); h1.add(cur); continue; }
    m = line.match(/^#{2,4}\s+(.+?)\s*#*\s*$/);
    if (m && cur) sub[m[1].trim()] = cur;
  }
  sections[slug] = { h1, sub };
}
const extra = JSON.parse(fs.readFileSync(path.join(__dirname, 'extra-links.json'), 'utf8'));
for (const [id, v] of Object.entries(extra)) if (v.slug) idToSlug[id] = v.slug;

const report = [];
const plain = (s) => s.replace(/[`*_]/g, '').replace(/\s+/g, ' ').trim();

const base = (x) => plain(x).replace(/\s*\(.*\)\s*$/, '').trim();
// 섹션 이름 하나를 그 페이지의 # 제목으로 찾는다 (### 소제목이면 속한 # 제목)
function findSec(slug, sec) {
  const s = sections[slug];
  const same = (h) => h === sec || plain(h) === plain(sec) || base(h) === base(sec);
  const h1 = [...s.h1].find(same);
  if (h1) return plain(h1);
  const sub = Object.keys(s.sub).find(same);
  if (sub) return plain(s.sub[sub]);
  return null;
}

// 이름이 달라 자동으로 못 찾는 섹션 (위키에서 섹션 이름이 바뀐 것)
const MANUAL = {
  '컴포넌트 기반 아키텍처와 유니티 클래스|CBD (컴포넌트 기반 개발)': ['컴포넌트 기반 개발'],
  '참조 메소드와 분류·식별 요소|GetComponent': ['GetComponent<>'],
  '참조 메소드와 분류·식별 요소|Layer (레이어) · Tag (태그)': ['레이어', '태그'],
  '참조 메소드와 분류·식별 요소|Find (파인드)': ['파인드'],
  '인터페이스 연계와 보안|EAI / ESB 연계 기술': ['EAI', 'ESB'],
  '수학적 개념과 좌표·방향 데이터|벡터 · Vector 클래스': ['벡터', '벡터 클래스'],
};

function link(id, title, sec, file) {
  const slug = idToSlug[id];
  if (!slug) { report.push(`${file}: 모르는 노션 링크 ${id} (${title}) → 글자만 남김`); return title; }
  if (!sec) return `[[${slug}]]`;
  if (MANUAL[slug + '|' + sec]) return MANUAL[slug + '|' + sec].map((h) => `[[${slug}#${h}]]`).join(' · ');
  const whole = findSec(slug, sec);
  if (whole) return `[[${slug}#${whole}]]`;
  // "변수 · 상수", "A, B" 처럼 여러 섹션을 함께 적은 경우
  const parts = sec.split(/\s*[·,]\s*/).filter(Boolean);
  const found = [...new Set(parts.map((p) => findSec(slug, p)).filter(Boolean))];
  if (found.length) {
    if (found.length < parts.length) report.push(`${file}: 「${slug}」 › 「${sec}」 일부만 찾음 → ${found.join(', ')}`);
    return found.map((h) => `[[${slug}#${h}]]`).join(' · ');
  }
  report.push(`${file}: 「${slug}」에 「${sec}」 섹션이 없음 → 페이지로만 링크`);
  return `[[${slug}]]`;
}

ORDER.forEach((id, i) => {
  const raw = fs.readFileSync(path.join(RAW, id + '.txt'), 'utf8').replace(/\r\n/g, '\n');
  const title = raw.match(/^title:\s*(.*)$/m)[1].trim();
  const content = raw.slice(raw.indexOf('\n---\n') + 5);
  const out = [];
  const lines = content.split('\n');
  for (let k = 0; k < lines.length; k++) {
    let l = lines[k];
    if (/^<h1\b/.test(l)) {
      const parts = [];
      while (k + 1 < lines.length && !/^<\/h1>/.test(lines[++k])) parts.push(lines[k]);
      out.push('', '# ' + parts.join(' ').replace(/<\/?b>/g, '').trim(), '');
      continue;
    }
    if (/^<\/?callout\b|^<\/callout>|^<p \/>$/.test(l.trim())) continue;
    // 항목 → 노션 위키 링크 (› 섹션 이름) 를 위키 안 링크로
    l = l.replace(/<mention url="https:\/\/app\.notion\.com\/p\/([0-9a-f]{32})[^"]*">([\s\S]*?)<\/mention>(?:\s*›\s*(.+?))?(?=\s*·\s*<mention|$)/g,
      (m, mid, t, sec) => link(mid, t.trim(), sec && sec.trim(), title));
    l = l.replace(/<mention url="https:\/\/app\.notion\.com\/p\/([0-9a-f]{32})[^"]*"\s*\/>/g, (m, mid) => link(mid, '', null, title));
    if (/<[a-z]+[ />]/i.test(l.replace(/\\</g, ''))) report.push(`${title}: 처리 못 한 태그: ${l.trim()}`);
    l = l.replace(/^\\- /, '- ').replace(/\\([\[\]~{}^])/g, '$1');
    out.push(l);
  }
  // 빈 줄 정리, 끝의 빈 일차 제거
  let body = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const secs = body.split(/\n(?=# )/);
  while (secs.length > 1 && /^# .*\n*$/.test(secs[secs.length - 1]) && !secs[secs.length - 1].split('\n').slice(1).join('').trim()) secs.pop();
  body = secs.map((s) => s.trim()).join('\n\n');
  const fm = `---\ntitle: ${title}\nicon: \nnotion: ${id}\norder: ${i + 1}\n---\n`;
  fs.writeFileSync(path.join(OUT, title.replace(/[\\/:*?"<>|]/g, '_') + '.md'), fm + body + '\n', 'utf8');
  console.log(`${title}: ${body.split('\n').filter((x) => /^# /.test(x)).length}일차`);
});
if (report.length) console.log('\n확인할 것:\n' + report.join('\n'));
