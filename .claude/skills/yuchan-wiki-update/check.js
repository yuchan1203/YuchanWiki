// 유찬위키 최신화 점검: 위키가 wiki/settings.json 규칙을 지키는지 확인해 어긋난 곳을 출력한다. 파일은 고치지 않는다
// 사용: node .claude/skills/yuchan-wiki-update/check.js
const fs = require('fs');
const path = require('path');

const WIKI = path.resolve(__dirname, '..', '..', '..', 'wiki');
const DEFAULTS = { maxPagesPerGroup: 7, maxGroupsPerCategory: 9, maxLinesPerPage: 100, allowSubheadingNumbers: false };

function stop(msg) {
  console.log('[시작할 수 없음] ' + msg);
  process.exit(1);
}
function readJson(name, fallback) {
  const file = path.join(WIKI, name);
  if (!fs.existsSync(file) && fallback) return fallback;
  if (!fs.existsSync(file)) stop(`wiki/${name} 파일이 없음`);
  const text = fs.readFileSync(file, 'utf8');
  try { return JSON.parse(text); } catch (e) {
    const comma = text.match(/,(?=\s*[\]}])/); // 가장 흔한 원인: 닫는 괄호 앞에 남은 쉼표
    return stop(`wiki/${name}: ` + (comma ? `${text.slice(0, comma.index).split('\n').length}번째 줄 끝에 쉼표가 남아 있음` : `JSON 오류, ${e.message.replace(/\s+/g, ' ')}`));
  }
}
function readDir(name) {
  const dir = path.join(WIKI, name);
  if (!fs.existsSync(dir)) stop(`wiki/${name} 폴더가 없음`);
  const out = {};
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.md')) continue;
    const text = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r/g, '');
    if (/^(<{7}|>{7}) /m.test(text)) stop(`wiki/${name}/${f}: 병합 충돌 표시가 남아 있음`);
    out[f.slice(0, -3)] = text;
  }
  return out;
}

// 코드 블록 안의 줄은 빈 줄로 바꾼다 (줄 번호는 유지)
function outsideCode(text) {
  let fence = false;
  return text.split('\n').map((line) => {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; return ''; }
    return fence ? '' : line;
  });
}
const plain = (s) => s.replace(/[`*]/g, '').trim();

const set = { ...DEFAULTS, ...readJson('settings.json', {}) };
const toc = readJson('toc.json');
const pages = readDir('pages');
const tasks = readDir('tasks');
const found = { '링크 없는 새 항목': [], '깨진 링크': [], '목차 오류': [], '볼드체': [], '소제목 번호': [], '긴 페이지': [], '페이지가 많은 소분류': [], '소분류가 많은 대분류': [], '아이콘 순서': [] };

const docs = [...Object.entries(pages).map(([k, t]) => ['pages', k, t]), ...Object.entries(tasks).map(([k, t]) => ['tasks', k, t])];
const heads = {};
for (const [, name, text] of docs) heads[name] = new Set(outsideCode(text).filter((l) => /^#{1,4}\s/.test(l)).map((l) => plain(l.replace(/^#+\s+/, ''))));

for (const [dir, name, text] of docs) {
  outsideCode(text).forEach((line, i) => {
    const at = `wiki/${dir}/${name}.md:${i + 1}`;
    const noCode = line.replace(/`[^`]*`/g, (m) => ' '.repeat(m.length));
    for (const m of line.matchAll(/\[\[([^\]|#]+)(?:#([^\]|]+))?(?:\|[^\]]*)?\]\]/g)) {
      if (noCode.slice(m.index, m.index + 2) !== '[[') continue; // 인라인 코드 안
      const target = heads[m[1].trim()];
      if (!target || (m[2] && !target.has(plain(m[2])))) found['깨진 링크'].push(`${at} ${m[0]}`);
    }
    if (/\*\*[^*\n]+\*\*/.test(noCode)) found['볼드체'].push(at);
    if (!set.allowSubheadingNumbers && /^#{3,}\s+\d+(\.\d+)*[.)]\s/.test(line)) found['소제목 번호'].push(`${at} ${line}`);
    if (dir === 'tasks' && /^[-*+]\s+\S/.test(line) && !line.includes('[[') && !line.includes('[실습]')) found['링크 없는 새 항목'].push(`${at} ${line}`);
  });
}

const listed = [];
for (const c of toc) {
  if (c.groups.length > set.maxGroupsPerCategory) found['소분류가 많은 대분류'].push(`${c.category}: ${c.groups.length}개 (최대 ${set.maxGroupsPerCategory})`);
  for (const g of c.groups) {
    if (g.pages.length > set.maxPagesPerGroup) found['페이지가 많은 소분류'].push(`${g.name}: ${g.pages.length}개 (최대 ${set.maxPagesPerGroup})`);
    g.pages.forEach((slug, i) => {
      listed.push(slug);
      if (!(slug in pages)) { found['목차 오류'].push(`파일이 없는 페이지: ${slug}`); return; }
      const icon = ((pages[slug].match(/^icon:[ \t]*(.*)$/m) || [])[1] || '').trim();
      const want = i === 9 ? '🔟' : [...String(i + 1)].map((d) => d + '️⃣').join('');
      if (icon !== want) found['아이콘 순서'].push(`${slug}: ${icon || '없음'} → ${want}`);
    });
  }
}
for (const [slug, text] of Object.entries(pages)) {
  const n = listed.filter((s) => s === slug).length;
  if (n !== 1) found['목차 오류'].push(`목차에 ${n}번 있는 페이지: ${slug}`);
  const lines = text.replace(/\n$/, '').split('\n').length;
  if (lines > set.maxLinesPerPage) found['긴 페이지'].push(`${slug}: ${lines}줄 (최대 ${set.maxLinesPerPage})`);
}

const bad = Object.entries(found).filter(([, list]) => list.length);
for (const [title, list] of bad) console.log(`[${title}] ${list.length}곳\n` + list.map((x) => '  ' + x).join('\n'));
console.log(bad.length ? `어긋난 곳: ${bad.map(([t, l]) => `${t} ${l.length}`).join(', ')}` : '모두 통과');
