/* 유찬위키 클라이언트 */
'use strict';

// 코드 블록 색칠: 언어가 적혀 있고 highlight.js 가 아는 언어일 때만 색을 입힌다
const md = window.markdownit({
  html: true, linkify: true, breaks: true, typographer: false,
  highlight(str, lang) {
    if (window.hljs && lang && hljs.getLanguage(lang)) {
      try { return hljs.highlight(str, { language: lang, ignoreIllegals: true }).value; } catch { /* 색 없이 보여 준다 */ }
    }
    return '';
  },
});
// http(s):// 로 시작하는 주소만 링크로 바꾼다. 끄지 않으면 CLAUDE.md, run.sh 같은 파일명을 도메인으로 읽어 링크로 만든다
md.linkify.set({ fuzzyLink: false });
// 들여쓰기로 만든 코드(``` 없음)는 언어를 고를 수 없으므로 표시해 둔다
md.renderer.rules.code_block = (tokens, i) => `<pre class="indented"><code>${md.utils.escapeHtml(tokens[i].content)}</code></pre>\n`;

// 코드 블록 위 드롭다운 목록. token 이 마크다운 ``` 뒤에 적히는 글자다
const CODE_LANGS = [
  { label: '일반 텍스트', token: '', alias: ['', 'text', 'txt', 'plaintext'] },
  { label: 'C#', token: 'cs', alias: ['cs', 'csharp', 'c#'] },
  { label: 'C', token: 'c', alias: ['c', 'h'] },
  { label: 'C++', token: 'cpp', alias: ['cpp', 'c++', 'cc', 'hpp'] },
  { label: 'Python', token: 'py', alias: ['py', 'python'] },
  { label: 'JavaScript', token: 'javascript', alias: ['javascript', 'js', 'jsx'] },
  { label: 'TypeScript', token: 'ts', alias: ['ts', 'typescript', 'tsx'] },
  { label: 'Java', token: 'java', alias: ['java'] },
  { label: 'JSON', token: 'json', alias: ['json'] },
  { label: 'YAML', token: 'yaml', alias: ['yaml', 'yml'] },
  { label: 'HTML', token: 'html', alias: ['html', 'htm'] },
  { label: 'HTTP', token: 'http', alias: ['http', 'https'] },
  { label: 'XML', token: 'xml', alias: ['xml'] },
  { label: 'CSS', token: 'css', alias: ['css'] },
  { label: 'SQL', token: 'sql', alias: ['sql'] },
  { label: 'Bash', token: 'bash', alias: ['bash', 'sh', 'shell', 'zsh'] },
  { label: 'Markdown', token: 'md', alias: ['md', 'markdown'] },
];
const codeLangIndex = (tok) => CODE_LANGS.findIndex((l) => l.alias.includes(String(tok || '').toLowerCase()));

// 코드 블록 드롭다운에서 숨길 언어 (로컬호스트 전용, 이 브라우저에만 저장한다)
function getHiddenCodeLangs() {
  try {
    const arr = JSON.parse(localStorage.getItem('hiddenCodeLangs') || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}
function setHiddenCodeLangs(arr) {
  try { localStorage.setItem('hiddenCodeLangs', JSON.stringify(arr)); } catch { /* 무시 */ }
}

const S = {
  toc: [],
  links: { aliases: {}, exclude: [] },
  pages: {},        // slug -> page 객체
  order: [],        // 목차 순서의 slug 목록
  sectionIndex: [], // 검색용 섹션 목록
  terms: null,      // 자동 링크 사전
  editing: null,    // 편집 중 상태
};

// 글 영역 가로 너비: 최대(화면에 맞춤) / 기본 / 좁음(기본의 75%). 이 브라우저에만 저장한다
const WIDTHS = [
  { v: 'wide', label: '최대', desc: '화면에 맞춰 글 영역을 최대한 넓게 보여 줍니다.' },
  { v: 'default', label: '기본', desc: '원래 너비입니다.' },
  { v: 'narrow', label: '좁음', desc: '기본의 약 75% 너비입니다.' },
];
function getWidth() {
  try { const v = localStorage.getItem('pageWidth'); if (WIDTHS.some((w) => w.v === v)) return v; } catch { /* 무시 */ }
  return 'default';
}
function applyWidth(v) {
  document.documentElement.dataset.width = v;
  try { localStorage.setItem('pageWidth', v); } catch { /* 무시 */ }
}
document.documentElement.dataset.width = getWidth();

// 화면 모드: PC 기본값(data-theme 없음) / 라이트 / 다크. 이 브라우저에만 저장한다
const THEMES = [
  { v: 'auto', label: 'PC 기본값', desc: 'PC(윈도우)의 밝은·어두운 설정을 따라갑니다.' },
  { v: 'light', label: '라이트 모드', desc: '항상 밝은 화면으로 보여 줍니다.' },
  { v: 'dark', label: '다크 모드', desc: '항상 어두운 화면으로 보여 줍니다.' },
];
function getTheme() {
  try { const v = localStorage.getItem('theme'); if (THEMES.some((t) => t.v === v)) return v; } catch { /* 무시 */ }
  return 'auto';
}
function applyTheme(v) {
  if (v === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = v;
  try { localStorage.setItem('theme', v); } catch { /* 무시 */ }
}

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s).toLowerCase().replace(/\s+/g, '');
const HANGUL = '가-힣ㄱ-ㅎㅏ-ㅣ';

/* =========================================================
   페이지 파일 해석
   ========================================================= */
function parsePage(slug, raw) {
  const meta = { title: slug, icon: '', source: '' };
  let body = raw.replace(/\r\n/g, '\n');
  const fm = body.match(/^---\n([\s\S]*?)\n---\n?/);
  if (fm) {
    for (const line of fm[1].split('\n')) {
      const m = line.match(/^(\w+):\s?(.*)$/);
      if (m) meta[m[1]] = m[2].trim();
    }
    body = body.slice(fm[0].length);
  }
  return { slug, raw, meta, body, sections: splitSections(body) };
}

function buildRaw(meta, body) {
  const lines = ['---', `title: ${meta.title}`, `icon: ${meta.icon || ''}`];
  // 나머지 항목(source, order …)은 원래 순서대로, 빈 값은 뺀다
  for (const [k, v] of Object.entries(meta)) if (k !== 'title' && k !== 'icon' && v) lines.push(`${k}: ${v}`);
  lines.push('---', '');
  return lines.join('\n') + body.replace(/^\n+/, '');
}

// "# 제목" 단위로 섹션을 나눈다 (코드블록 안의 #은 무시)
function splitSections(body) {
  const sections = [];
  let cur = { title: '', lines: [] };
  let fence = false;
  for (const line of body.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const h = !fence && line.match(/^#\s+(.+?)\s*#*\s*$/);
    if (h) {
      if (cur.title || cur.lines.join('').trim()) sections.push(cur);
      cur = { title: h[1].trim(), lines: [] };
    } else cur.lines.push(line);
  }
  if (cur.title || cur.lines.join('').trim()) sections.push(cur);
  const used = new Set();
  return sections.map((s) => {
    const text = s.lines.join('\n');
    let id = s.title ? sectionId(s.title) : 'intro';
    while (used.has(id)) id += '-';
    used.add(id);
    return { title: s.title, id, text, subs: findSubs(text), todos: findTodos(text) };
  });
}

function sectionId(title) {
  return 's-' + plainInline(title).trim().replace(/\s+/g, '-');
}

function findSubs(text) {
  const out = [];
  let fence = false;
  for (const line of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const m = !fence && line.match(/^#{2,4}\s+(.+?)\s*#*\s*$/);
    if (m) out.push(m[1]);
  }
  return out;
}

function findTodos(text) {
  const out = [];
  const re = /^:::todo[ \t]*(.*)\n([\s\S]*?)^:::[ \t]*$/gm;
  let m;
  while ((m = re.exec(text))) out.push({ source: m[1].trim(), body: m[2].trim() });
  return out;
}

// 인라인 마크다운을 평문으로
const WIKILINK_RE = /\[\[([^\]|#]+)(?:#([^\]|]+))?(?:\|([^\]]+))?\]\]/g;

function plainInline(s) {
  return String(s)
    .replace(WIKILINK_RE, (m, page, sec, text) => text || sec || page)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/[`*_~]/g, '')
    .replace(/\\([\\`*_{}\[\]()#+\-.!<>|~$^])/g, '$1');
}

function plainText(mdText) {
  return mdText
    .split('\n')
    .filter((l) => !/^:::/.test(l) && !/^\s*(```|~~~)/.test(l))
    .map((l) => plainInline(l.replace(/^\s*(#{1,6}|[-*+]|\d+\.|>|\|)\s*/, '')).replace(/\|/g, ' '))
    .join('\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

/* =========================================================
   데이터 불러오기
   ========================================================= */
// 읽기 전용 사이트(GitHub Pages)에서는 서버 대신 wiki.json 을 읽고 편집 기능을 숨긴다
const STATIC = !!window.WIKI_STATIC;
if (STATIC) document.documentElement.classList.add('readonly');

async function loadData() {
  const res = await fetch(STATIC ? 'wiki.json' : '/api/wiki', { cache: 'no-cache' });
  const data = await res.json();
  S.toc = data.toc || [];
  S.links = Object.assign({ aliases: {}, exclude: [] }, data.links || {});
  S.pages = {};
  S.lines = {}; // 파일 줄 수 (설정 화면의 점검용)
  for (const [slug, raw] of Object.entries(data.pages)) { S.pages[slug] = parsePage(slug, raw); S.lines[slug] = (raw.match(/\n/g) || []).length; }
  S.tasks = {};
  for (const [name, raw] of Object.entries(data.tasks || {})) S.tasks[name] = parseTask(name, raw);
  S.stats = data.stats; // 예전 서버는 이 값을 보내지 않는다 (undefined)
  rebuildIndexes();
}

/* =========================================================
   정리과제 (wiki/tasks): 일차별 키워드 목록. 블록 편집 등에서는 '@이름' 키로 부른다
   ========================================================= */
S.tasks = {};
S.backlinks = {}; // 위키 slug -> [{ name, day }] 이 페이지를 가리키는 정리과제 일차
const isTaskKey = (k) => String(k).startsWith('@');
const docOf = (key) => (isTaskKey(key) ? S.tasks[key.slice(1)] : S.pages[key]);
const taskHref = (name, sid) => '#/t/' + encodeURIComponent(name) + (sid ? '/' + encodeURIComponent(sid) : '');
const docHref = (key, sid) => (isTaskKey(key) ? taskHref(key.slice(1), sid) : pageHref(key, sid));
const taskList = () => Object.values(S.tasks).sort((a, b) => (+a.meta.order || 99) - (+b.meta.order || 99) || a.name.localeCompare(b.name));

function parseTask(name, raw) {
  const t = parsePage('@' + name, raw);
  t.kind = 'task';
  t.name = name;
  return t;
}

// 정리과제의 첫 단계 항목과 상태
// done: 위키 링크가 있음 / found: 같은 이름의 위키 섹션이 있음(연결 안 함) / new: 위키에 없음 / skip: [실습]
function taskItems(t) {
  const items = [];
  let day = '';
  let fence = false;
  t.body.split('\n').forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence) return;
    const h = line.match(/^#\s+(.+?)\s*#*\s*$/);
    if (h) { day = plainInline(h[1]).trim(); return; }
    const m = line.match(/^[-*+]\s+(.*)$/);
    if (m) { items.push({ line: i, day, raw: m[1], subs: [] }); return; }
    const sm = line.match(/^\s+[-*+]\s+(.*)$/);
    const last = items[items.length - 1];
    if (sm && last && last.day === day) last.subs.push(sm[1]);
  });
  for (const it of items) {
    it.label = it.raw.split(/\s+→\s*/)[0].trim();
    it.links = [...it.raw.matchAll(WIKILINK_RE)].map((m) => ({ slug: m[1].trim(), sec: m[2] && m[2].trim() }));
    if (/\[실습\]/.test(it.raw)) it.status = 'skip';
    else if (it.links.length) it.status = 'done';
    else {
      it.target = matchTerm(it.label);
      it.status = it.target ? 'found' : 'new';
    }
  }
  return items;
}

// 항목 이름과 같은 위키 페이지·섹션을 찾는다 (자동 링크 사전 이용)
function matchTerm(label) {
  if (!S.terms) return null;
  const text = plainInline(label).replace(/[?？]\s*$/, '').trim();
  for (const v of [text, ...termVariants(text)]) {
    const t = S.terms.map.get(norm(v));
    if (t) return t;
  }
  return null;
}

// 자동 링크 대상(t)을 [[slug#섹션]] 글자로
function wikiRef(t) {
  if (t.kind === 'page' || !t.sid) return `[[${t.slug}]]`;
  const sec = S.pages[t.slug].sections.find((x) => x.id === t.sid.split('--')[0]);
  return sec ? `[[${t.slug}#${plainInline(sec.title).trim()}]]` : `[[${t.slug}]]`;
}

function computeTasks() {
  S.backlinks = {};
  for (const t of taskList()) {
    t.items = taskItems(t);
    t.pending = t.items.filter((x) => x.status === 'new' || x.status === 'found').length;
    for (const it of t.items) for (const l of it.links) {
      const list = (S.backlinks[l.slug] = S.backlinks[l.slug] || []);
      if (!list.some((x) => x.name === t.name && x.day === it.day)) list.push({ name: t.name, day: it.day });
    }
  }
}

function renderTasksNav() {
  const box = $('#tasks-nav');
  if (!box) return;
  const list = taskList();
  box.innerHTML = `<div class="tasks-title"><span>📋 정리과제</span>${STATIC ? '' : '<button class="add-page" id="add-task" title="새 정리과제">+</button>'}</div>` +
    list.map((t) => `<a class="toc-page task-link" href="${taskHref(t.name)}" data-task="${esc(t.name)}"><span class="name">${esc(t.meta.title)}</span>${t.pending ? `<span class="badge" title="위키에 아직 반영하지 않은 항목">${t.pending}</span>` : ''}</a>`).join('');
  const add = $('#add-task');
  if (add) add.addEventListener('click', createTask);
  markActive();
}

async function createTask() {
  const title = prompt('새 정리과제 이름 (예: 네트워크 정리과제)');
  if (!title || !title.trim()) return;
  const res = await fetch('/api/task', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title }) });
  const data = await res.json();
  if (!res.ok) return alert(data.error || '만들지 못했어요');
  await loadData();
  location.hash = taskHref(data.slug);
}

// 「다음 일차」: 마지막 일차 다음 번호로 빈 일차를 만들고 바로 쓰기 시작한다
function addNextDay(key) {
  if (S.blk) commitBlock();
  const t = docOf(key);
  const nums = [...t.body.matchAll(/^#\s+(\d+)\s*일차\s*$/gm)].map((m) => +m[1]);
  const n = (nums.length ? Math.max(...nums) : 0) + 1;
  const body = t.body.replace(/\s+$/, '') + (t.body.trim() ? '\n\n' : '') + `# ${n}일차\n`;
  savePageBody(key, body);
  rerenderPageBody(key);
  const p = docOf(key);
  const h = p.blocks[p.blocks.length - 1];
  startBlockEdit(key, { insertAt: h.end });
  $('.blk-edit')?.scrollIntoView({ block: 'center' });
}

// 정리과제 항목 옆에 상태 표시와 버튼을 붙인다
function decorateTask(t, root) {
  const items = taskItems(t);
  const lis = [...root.querySelectorAll('.wiki-section > .md > .blk > ul > li, .wiki-section > .md > .blk > ol > li')];
  if (lis.length !== items.length) return; // 구조가 예상과 다르면 표시하지 않는다
  lis.forEach((li, i) => {
    const it = items[i];
    li.classList.add('task-item', 'st-' + it.status);
    const box = document.createElement('span');
    box.className = 'task-st';
    if (it.status === 'done') box.innerHTML = '<span class="chip done" title="위키에 연결됨">✓</span>';
    else if (it.status === 'skip') box.innerHTML = '<span class="chip skip">실습</span>';
    else if (STATIC) box.innerHTML = '<span class="chip new" title="위키에 아직 없음">미반영</span>';
    else if (it.status === 'found') box.innerHTML = `<button class="chip found task-act" data-act="link" data-line="${it.line}" title="${esc(it.target.label)} 에 연결">🔗 연결: ${esc(it.target.label)}</button>`;
    else box.innerHTML = `<button class="chip new task-act" data-act="make" data-line="${it.line}" title="위키 페이지에 빈 섹션을 만들고 연결">＋ 위키에 추가</button>`;
    const sub = li.querySelector(':scope > ul, :scope > ol');
    const host = li.querySelector(':scope > p') || li;
    if (sub && host === li) li.insertBefore(box, sub); else host.appendChild(box);
  });
}

// 정리과제 한 줄 끝에 링크를 붙여 저장
function linkTaskLine(key, line, ref) {
  const t = docOf(key);
  const lines = t.body.split('\n');
  lines[line] = lines[line].replace(/\s+$/, '') + ' → ' + ref;
  savePageBody(key, lines.join('\n'));
}

function taskAction(btn) {
  const key = btn.closest('.page-wrap').dataset.slug;
  const t = docOf(key);
  const it = taskItems(t).find((x) => x.line === +btn.dataset.line);
  if (!it) return;
  const scroll = $('#main').scrollTop;
  const done = () => { rerenderPageBody(key); $('#main').scrollTop = scroll; };
  if (btn.dataset.act === 'link') { linkTaskLine(key, it.line, wikiRef(it.target)); done(); toast('연결했어요'); return; }
  pickPage(`「${plainInline(it.label)}」 섹션을 넣을 위키 페이지`, (slug) => {
    const title = it.label.replace(/[?？]\s*$/, '').trim();
    const p = S.pages[slug];
    const todo = [`:::todo ${t.meta.title} ${it.day}`, ...it.subs.map((x) => '- ' + x), ':::'].join('\n');
    savePageBody(slug, p.body.replace(/\s+$/, '') + `\n\n# ${title}\n\n${todo}\n`);
    linkTaskLine(key, it.line, `[[${slug}#${plainInline(title).trim()}]]`);
    done();
    toast(`「${p.meta.title}」 맨 아래에 섹션을 만들었어요`);
  });
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.task-act');
  if (btn) { e.preventDefault(); taskAction(btn); }
});

// 위키 페이지 고르기 창
function pickPage(title, onPick) {
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<div class="modal page-picker" role="dialog" aria-label="${esc(title)}">
    <div class="pp-head"><b>${esc(title)}</b><input type="search" placeholder="페이지 이름으로 찾기" autocomplete="off"></div>
    <div class="pp-list"></div>
    <div class="pp-foot">새 페이지가 필요하면 먼저 왼쪽 목차의 소분류 ＋ 로 만든 뒤 다시 누르세요 · Esc 닫기</div></div>`;
  document.body.appendChild(back);
  const input = back.querySelector('input');
  const list = back.querySelector('.pp-list');
  const close = () => back.remove();
  const draw = () => {
    const q = norm(input.value);
    const hits = S.order.filter((s) => !q || norm(S.pages[s].meta.title + S.pages[s].group + S.pages[s].category).includes(q));
    list.innerHTML = hits.map((s) => `<button class="pp-item" data-slug="${esc(s)}"><span>${esc(S.pages[s].meta.icon || '📄')} ${esc(S.pages[s].meta.title)}</span><small>${esc(S.pages[s].category)} › ${esc(S.pages[s].group)}</small></button>`).join('') || '<div class="pp-empty">찾는 페이지가 없어요</div>';
  };
  list.addEventListener('click', (e) => { const b = e.target.closest('.pp-item'); if (b) { close(); onPick(b.dataset.slug); } });
  input.addEventListener('input', draw);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'Enter') { const b = list.querySelector('.pp-item'); if (b) { close(); onPick(b.dataset.slug); } }
  });
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  draw();
  input.focus();
}

function rebuildIndexes() {
  // 목차 순서 + 목차에 없는 페이지
  S.order = [];
  const where = {};
  for (const c of S.toc) for (const g of c.groups) for (const slug of g.pages) {
    if (S.pages[slug]) { S.order.push(slug); where[slug] = { category: c.category, group: g.name }; }
  }
  const orphans = Object.keys(S.pages).filter((s) => !where[s]).sort();
  for (const s of orphans) { S.order.push(s); where[s] = { category: '분류 없음', group: '분류 없음' }; }
  for (const slug of S.order) Object.assign(S.pages[slug], where[slug]);

  S.sectionIndex = [];
  for (const slug of S.order) {
    const p = S.pages[slug];
    for (const sec of p.sections) {
      const text = plainText(sec.text);
      S.sectionIndex.push({
        slug, sec, pageTitle: p.meta.title, category: p.category,
        heading: plainInline(sec.title), text,
        nPage: norm(p.meta.title), nHead: norm(plainInline(sec.title)), nText: norm(text),
        subs: sec.subs.map((s) => ({ title: plainInline(s).trim(), n: norm(plainInline(s)), id: sec.id + '--' + plainInline(s).trim().replace(/\s+/g, '-') })),
      });
    }
  }
  S.terms = buildTerms();
  computeTasks();
  renderToc();
  renderTasksNav();
  updateTodoCount();
}

/* =========================================================
   자동 링크 사전
   ========================================================= */
const DEFAULT_EXCLUDE = ['개요', '정의', '개념', '특징', '장점', '단점', '종류', '예시', '예제', '정리', '요약', '기타', '참고', '사용법', '사용 예', '주의', '주의사항', '비교', '차이', '차이점', '활용', '구성', '구조', '원리', '목적', '역할', '방법', '과정', '문제', '해결', '결론'];

function termVariants(rawHeading) {
  let h = plainInline(rawHeading).trim();
  h = h.replace(/^\d+(\.\d+)*[.)]?\s+/, '').trim();
  if (!h || h.length > 30) return [];
  if (/\s(vs\.?|VS)\s/.test(h) || /[?？]$/.test(h)) return [];
  const out = new Set([h]);
  const m = h.match(/^(.+?)\s*\((.+)\)$/);
  if (m) { out.add(m[1].trim()); m[2].split(/[,·/]/).forEach((x) => x.trim() && out.add(x.trim())); }
  if (/\(\)$/.test(h)) out.add(h.replace(/\(\)$/, ''));
  return [...out].filter((t) => {
    const hasHangul = new RegExp(`[${HANGUL}]`).test(t);
    return hasHangul ? t.length >= 1 : t.replace(/\W/g, '').length >= 2;
  });
}

function buildTerms() {
  const map = new Map(); // norm(term) -> [{term, slug, sid, kind}]
  const add = (term, target) => {
    const k = norm(term);
    if (!k) return;
    if (!map.has(k)) map.set(k, []);
    const list = map.get(k);
    if (!list.some((t) => t.slug === target.slug && t.sid === target.sid)) list.push({ term, ...target });
  };
  for (const slug of S.order) {
    const p = S.pages[slug];
    for (const t of termVariants(p.meta.title)) add(t, { slug, sid: null, kind: 'page', label: p.meta.title });
    for (const sec of p.sections) {
      if (!sec.title) continue;
      for (const t of termVariants(sec.title)) add(t, { slug, sid: sec.id, kind: 'sec', label: plainInline(sec.title) });
      // 소제목은 `Awake()` 처럼 코드 이름인 것만 용어로 쓴다 (일반 소제목은 너무 흔한 단어가 많음)
      for (const sub of sec.subs) {
        if (!/^(\d+[.)]\s*)?`[^`]+`(\s*\(.*\))?$/.test(sub.trim())) continue;
        const subId = sec.id + '--' + plainInline(sub).trim().replace(/\s+/g, '-');
        for (const t of termVariants(sub)) add(t, { slug, sid: subId, kind: 'sub', label: plainInline(sub) });
      }
    }
  }
  const exclude = new Set([...DEFAULT_EXCLUDE, ...(S.links.exclude || [])].map(norm));
  const resolved = new Map();
  for (const [k, list] of map) {
    if (exclude.has(k)) continue;
    let pick = list.find((t) => t.kind === 'page');
    if (!pick) {
      const secs = list.filter((t) => t.kind === 'sec');
      if (secs.length === 1) pick = secs[0];
      else if (secs.length === 0 && list.length === 1) pick = list[0];
    }
    if (pick) resolved.set(k, pick); // 여러 곳을 가리키는 애매한 용어는 링크하지 않는다
  }
  // 별칭: { "별칭": "원래 용어" }
  for (const [alias, target] of Object.entries(S.links.aliases || {})) {
    const t = resolved.get(norm(target));
    if (t) resolved.set(norm(alias), { ...t, term: alias });
  }
  // 몇 페이지에 등장하는 단어인지 센다. 흔한 단어는 같은 대분류 안에서만 링크한다
  const pageTexts = S.order.map((s) => norm(S.pages[s].meta.title + ' ' + S.pages[s].sections.map((x) => plainText(x.title + '\n' + x.text)).join(' ')));
  for (const [k, t] of resolved) t.df = pageTexts.filter((txt) => txt.includes(k)).length;
  const keys = [...resolved.keys()].sort((a, b) => b.length - a.length);
  if (!keys.length) return { map: resolved, re: null };
  const PARTICLES = '에서|에게|으로|까지|부터|보다|처럼|이라는|이라고|이란|라는|라고|이다|이며|이고|이나|이랑|이자|와의|과의|에는|에도|로는|은|는|이|가|을|를|의|에|와|과|도|로|만|나|란|랑|인|들';
  const pat = keys.map((k) => [...k].map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s?')).join('|');
  const re = new RegExp(
    `(?<![${HANGUL}A-Za-z0-9_])(${pat})(?=$|[^${HANGUL}A-Za-z0-9_]|(?:${PARTICLES}){1,3}(?![${HANGUL}]))`,
    'gi'
  );
  return { map: resolved, re };
}

// 렌더된 섹션 안의 글자에 자동 링크를 붙인다
const COMMON_DF = 10; // 이 수보다 많은 페이지에 나오는 단어는 "흔한 단어"로 본다

function autolink(root, slug, sid, used = new Set()) {
  const T = S.terms;
  if (!T || !T.re) return;
  const myCat = S.pages[slug] && S.pages[slug].category;
  const skip = (t) =>
    (t.slug === slug && (t.sid === sid || (t.sid && t.sid.startsWith(sid + '--')) || t.kind === 'page')) ||
    (t.df > COMMON_DF && S.pages[t.slug] && S.pages[t.slug].category !== myCat);

  // 인라인 코드가 용어와 정확히 같으면 코드 전체를 링크
  root.querySelectorAll('code').forEach((code) => {
    if (code.closest('pre, a, h1, h2, h3, h4, summary')) return;
    const t = T.map.get(norm(code.textContent));
    if (!t || skip(t) || used.has(t.slug + '|' + t.sid)) return;
    used.add(t.slug + '|' + t.sid);
    const a = makeAutoLink(t);
    code.replaceWith(a);
    a.appendChild(code);
  });

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      if (!n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      // .code-head, .img-head 는 코드 언어·이미지 크기 선택 도구다. 여기 글자는 본문이 아니다
      if (n.parentElement.closest('a, code, pre, h1, h2, h3, h4, summary, .todo-head, .code-head, .img-head')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const text = node.nodeValue;
    T.re.lastIndex = 0;
    let m, last = 0, frag = null;
    while ((m = T.re.exec(text))) {
      const t = T.map.get(norm(m[1]));
      const key = t && t.slug + '|' + t.sid;
      if (!t || skip(t) || used.has(key)) continue;
      used.add(key);
      frag = frag || document.createDocumentFragment();
      frag.append(text.slice(last, m.index));
      const a = makeAutoLink(t);
      a.textContent = m[1];
      frag.append(a);
      last = m.index + m[1].length;
    }
    if (frag) { frag.append(text.slice(last)); node.replaceWith(frag); }
  }
}

function makeAutoLink(t) {
  const a = document.createElement('a');
  a.className = 'autolink';
  a.href = pageHref(t.slug, t.sid);
  a.dataset.slug = t.slug;
  if (t.sid) a.dataset.sid = t.sid;
  return a;
}

/* =========================================================
   마크다운 렌더링
   ========================================================= */
// :::todo / :::note / :::toggle 블록을 HTML로 바꾼다
function preprocess(src) {
  const out = [];
  const stack = [];
  let fence = false;
  for (const line of src.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (!fence) {
      const open = line.match(/^:::(todo|note|toggle)\b[ \t]*(.*)$/);
      if (open) {
        const [, kind, arg] = open;
        stack.push(kind);
        if (kind === 'todo') out.push(`<div class="todo-block"><div class="todo-head">✏️ 아직 작성되지 않은 항목${arg ? ' · ' + esc(arg) : ''}</div>`, '');
        else if (kind === 'note') out.push(`<div class="note-block"><span class="note-icon">${esc(arg || '💡')}</span><div class="note-body">`, '');
        else out.push(`<details class="toggle-block"><summary>${md.renderInline(arg || '펼치기')}</summary>`, '');
        continue;
      }
      if (/^:::[ \t]*$/.test(line) && stack.length) {
        const kind = stack.pop();
        out.push('', kind === 'toggle' ? '</details>' : kind === 'note' ? '</div></div>' : '</div>', '');
        continue;
      }
    }
    out.push(fence ? line : line.replace(WIKILINK_RE, (m, page, sec, text) => {
      const slug = page.trim();
      const label = (text || (sec ? sec.trim() : slug)).replace(/[[\]]/g, '');
      const sid = sec ? sectionId(sec) : null;
      const href = !S.pages[slug] && S.tasks[slug] ? taskHref(slug, sid) : pageHref(slug, sid);
      return `[${label}](<${href}>)`;
    }));
  }
  while (stack.length) { const k = stack.pop(); out.push('', k === 'toggle' ? '</details>' : k === 'note' ? '</div></div>' : '</div>', ''); }
  return out.join('\n');
}

// 코드 블록 위에 언어 이름(편집 가능한 화면에서는 드롭다운)을 붙인다
function decorateCode(root, editable) {
  root.querySelectorAll('pre:not(.indented)').forEach((pre) => {
    const tok = (pre.querySelector('code')?.className.match(/language-(\S+)/) || [])[1] || '';
    const i = codeLangIndex(tok);
    const wrap = document.createElement('div');
    wrap.className = 'code-block';
    const head = document.createElement('div');
    head.className = 'code-head';
    if (editable) {
      const sel = document.createElement('select');
      sel.className = 'code-lang';
      sel.title = '코드 언어 선택';
      const hidden = getHiddenCodeLangs();
      CODE_LANGS.forEach((l) => {
        if (!l.token || !hidden.includes(l.token) || (i >= 0 && CODE_LANGS[i].token === l.token)) {
          sel.add(new Option(l.label, l.token));
        }
      });
      if (i < 0) sel.add(new Option(tok, tok)); // 목록에 없는 언어는 그대로 보여 준다
      sel.value = i < 0 ? tok : CODE_LANGS[i].token;
      head.appendChild(sel);
    } else {
      const span = document.createElement('span');
      span.className = 'code-lang';
      span.textContent = i < 0 ? tok : CODE_LANGS[i].label;
      head.appendChild(span);
    }
    pre.replaceWith(wrap);
    wrap.append(head, pre);
  });
}

// n 번째 코드 블록의 언어를 바꾼 마크다운 글을 돌려준다
function setFenceLang(text, n, lang) {
  const lines = text.split('\n');
  let inFence = false;
  let k = -1;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(\s*(?:```+|~~~+))(.*)$/);
    if (!m) continue;
    if (!inFence && ++k === n) { lines[i] = m[1] + lang; break; }
    inFence = !inFence;
  }
  return lines.join('\n');
}

function renderMarkdown(text, { editable = false } = {}) {
  const div = document.createElement('div');
  div.className = 'md';
  div.innerHTML = md.render(preprocess(text));
  decorateCode(div, editable);
  div.querySelectorAll('a[href^="http"]').forEach((a) => { a.target = '_blank'; a.rel = 'noopener'; });
  div.querySelectorAll('a[href^="#/t/"]').forEach((a) => a.classList.add('wikilink', 'tasklink'));
  div.querySelectorAll('a[href^="#/p/"]').forEach((a) => {
    const slug = decodeURIComponent(a.getAttribute('href').slice(4).split('/')[0]);
    a.classList.add('wikilink');
    if (!S.pages[slug]) { a.classList.add('broken'); a.title = '없는 페이지: ' + slug; }
  });
  // 머리글이 비어 있는 표는 머리글 줄을 숨긴다
  div.querySelectorAll('table').forEach((t) => {
    const ths = [...t.querySelectorAll('thead th')];
    if (ths.length && ths.every((th) => !th.textContent.trim())) t.querySelector('thead').remove();
  });
  // 이미지 경로는 페이지 파일(wiki/pages) 기준이므로 앱 주소 기준으로 바꾼다
  div.querySelectorAll('img[src^="../images/"]').forEach((img) => { img.setAttribute('src', img.getAttribute('src').slice(3)); });
  // 이미지 크기·정렬 (경로 뒤 #w=50&a=center 에 저장돼 있다) 과 설명(alt)
  div.querySelectorAll('img').forEach((img) => {
    const { size, align } = readImgOpts(img);
    img.style.width = size + '%'; // 보기 영역 폭 기준 (원본이 작아도 그 폭에 맞춘다)
    img.classList.add('img-' + align);
    if (img.alt.trim()) {
      const cap = document.createElement('span');
      cap.className = 'img-cap';
      cap.style.textAlign = align;
      cap.textContent = img.alt;
      img.after(cap);
    }
    if (editable) img.before(imgHead(size, align));
  });
  return div;
}

// 이미지 크기(보기 영역 대비 %)와 정렬. 기본값은 100%, 좌측이며 기본값이면 마크다운에 아무것도 적지 않는다
const IMG_SIZES = [100, 75, 50, 25];
const IMG_ALIGNS = [{ value: 'left', label: '좌측' }, { value: 'center', label: '중앙' }, { value: 'right', label: '우측' }];

// img 의 src 에서 #w=50&a=center 부분을 읽고, src 는 경로만 남긴다
function readImgOpts(img) {
  const src = img.getAttribute('src') || '';
  const h = src.indexOf('#');
  const opt = { size: 100, align: 'left' };
  if (h < 0) return opt;
  img.setAttribute('src', src.slice(0, h));
  const q = new URLSearchParams(src.slice(h + 1));
  if (IMG_SIZES.includes(+q.get('w'))) opt.size = +q.get('w');
  if (IMG_ALIGNS.some((a) => a.value === q.get('a'))) opt.align = q.get('a');
  return opt;
}

// 이미지 위에 크기·정렬 드롭다운 (코드 블록의 언어 드롭다운과 같은 방식)
function imgHead(size, align) {
  const head = document.createElement('span');
  head.className = 'img-head';
  const make = (key, label, title, items, cur) => {
    const lab = document.createElement('span');
    lab.className = 'img-lab';
    lab.textContent = label;
    const sel = document.createElement('select');
    sel.className = 'img-opt';
    sel.dataset.k = key;
    sel.title = title;
    items.forEach(([v, t]) => sel.add(new Option(t, v)));
    sel.value = cur;
    head.append(lab, sel);
  };
  make('size', '크기', '이미지 크기 (보기 영역 대비)', IMG_SIZES.map((s) => [s, s + '%']), size);
  make('align', '정렬', '이미지 정렬', IMG_ALIGNS.map((a) => [a.value, a.label]), align);
  return head;
}

// 이미지 주소를 ![alt]( 바로 뒤에서부터 읽는다. 파일 이름에 괄호가 있어도 짝이 맞으면 한 덩어리로 본다
function imgUrlEnd(line, from) {
  let depth = 0;
  for (let i = from; i < line.length; i++) {
    const c = line[i];
    if (c === '(') depth++;
    else if (c === ')') { if (!depth) return i; depth--; }
    else if (/\s/.test(c)) return i;
  }
  return -1; // 닫는 괄호가 없다
}

// n 번째 이미지의 크기·정렬을 바꾼 마크다운 글을 돌려준다 (코드 블록 안은 건너뛴다)
function setImageOpts(text, n, size, align) {
  const lines = text.split('\n');
  let inFence = false;
  let k = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) { inFence = !inFence; continue; }
    if (inFence) continue;
    const re = /!\[[^\]]*\]\(/g;
    let line = lines[i];
    let m;
    while ((m = re.exec(line))) {
      const from = m.index + m[0].length;
      const end = imgUrlEnd(line, from);
      if (end < 0) break;
      if (++k !== n) { re.lastIndex = end; continue; }
      const url = line.slice(from, end);
      if (url.startsWith('<')) break;
      const q = [];
      if (size !== 100) q.push('w=' + size);
      if (align !== 'left') q.push('a=' + align);
      const base = url.replace(/#[wa]=[^#]*$/, '');
      line = line.slice(0, from) + base + (q.length ? '#' + q.join('&') : '') + line.slice(end);
      break;
    }
    lines[i] = line;
  }
  return lines.join('\n');
}

function renderPageBody(page, { links = true } = {}) {
  const frag = document.createDocumentFragment();
  const used = new Set(); // 같은 용어는 페이지에서 처음 한 번만 링크
  for (const sec of page.sections) {
    const el = document.createElement('section');
    el.className = 'wiki-section';
    el.id = sec.id;
    if (sec.title) {
      const h = document.createElement('h1');
      h.innerHTML = md.renderInline(sec.title);
      el.appendChild(h);
    }
    const body = renderMarkdown(sec.text);
    body.classList.add('section-body');
    if (!sec.text.trim()) body.innerHTML = '<p class="empty-section">아직 내용이 없어요.</p>';
    if (!sec.title) body.classList.remove('section-body');
    el.appendChild(body);
    body.querySelectorAll('h2, h3, h4').forEach((h) => { h.id = sec.id + '--' + plainInline(h.textContent).trim().replace(/\s+/g, '-'); });
    if (links) autolink(body, page.slug, sec.id, used);
    frag.appendChild(el);
  }
  return frag;
}

/* =========================================================
   라우팅
   ========================================================= */
function pageHref(slug, sid) {
  return '#/p/' + encodeURIComponent(slug) + (sid ? '/' + encodeURIComponent(sid) : '');
}

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [pathPart, query = ''] = h.split('?');
  const parts = pathPart.split('/').map(decodeURIComponent);
  return { parts, q: new URLSearchParams(query) };
}

let lastRoute = '';
async function route() {
  if (S.blk) commitBlock(); // 페이지에서 고치던 블록은 저장하고 넘어간다
  if (S.editing && S.editing.dirty && location.hash !== S.editing.hash) {
    if (!confirm('저장하지 않은 내용이 있어요. 나갈까요?')) { history.replaceState(null, '', S.editing.hash); return; }
  }
  if (S.editing && location.hash !== S.editing.hash) S.editing = null;
  const { parts, q } = parseHash();
  const main = $('#main');
  hideTip();
  // 원본 편집 화면에서는 목차 사이드바를 숨겨 글 쓸 자리를 넓힌다
  document.body.classList.toggle('editing', parts[0] === 'edit' && !!parts[1] && !STATIC);
  const prevRoute = lastRoute;
  lastRoute = parts[0] || '';
  if (parts[0] === 'p' && parts[1]) showPage(parts[1], parts[2], prevRoute === 'p');
  else if (parts[0] === 't' && parts[1]) showPage('@' + parts[1], parts[2], prevRoute === 't');
  else if (parts[0] === 'edit' && parts[1] && STATIC) { location.replace(pageHref(parts[1])); return; }
  else if (parts[0] === 'edit' && parts[1]) showEditor(parts[1]);
  else if (parts[0] === 'search') showSearch(q.get('q') || '', q.get('cat') || '', q.get('t') === '1');
  else if (parts[0] === 'todo') showTodo(q.get('cat') || '');
  else if (parts[0] === 'stats') showStats();
  else if (parts[0] === 'settings') showSettings();
  else showHome();
  markActive();
  if ((parts[0] !== 'p' && parts[0] !== 't') || !parts[2]) main.scrollTop = 0;
}

function markActive() {
  const { parts } = parseHash();
  document.querySelectorAll('.side-nav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === (parts[0] || 'home') || (a.dataset.nav === 'home' && !parts[0])));
  document.querySelectorAll('.toc-page').forEach((a) => {
    const on = (parts[0] === 'p' || parts[0] === 'edit') && a.dataset.slug === parts[1];
    a.classList.toggle('active', on);
    if (on) { const d = a.closest('details.toc-group'); if (d) { d.open = true; d.closest('details.toc-cat').open = true; } }
  });
  document.querySelectorAll('.task-link').forEach((a) => a.classList.toggle('active', parts[0] === 't' && a.dataset.task === parts[1]));
}

/* =========================================================
   사이드바 목차
   ========================================================= */
function tocState() { try { return JSON.parse(localStorage.getItem('tocOpen') || '{}'); } catch { return {}; } }
function saveTocState(st) { try { localStorage.setItem('tocOpen', JSON.stringify(st)); } catch { /* 무시 */ } }

function renderToc() {
  const st = tocState();
  const box = $('#toc');
  box.innerHTML = '';
  const cats = [...S.toc];
  const orphans = S.order.filter((s) => S.pages[s].category === '분류 없음');
  if (orphans.length) cats.push({ category: '분류 없음', groups: [{ name: '분류 없음', pages: orphans }] });
  for (const c of cats) {
    const cd = document.createElement('details');
    cd.className = 'toc-cat';
    cd.open = st['c:' + c.category] !== false;
    cd.innerHTML = `<summary>${esc(c.category)}</summary>`;
    cd.addEventListener('toggle', () => { const s2 = tocState(); s2['c:' + c.category] = cd.open; saveTocState(s2); });
    for (const g of c.groups) {
      const gd = document.createElement('details');
      gd.className = 'toc-group';
      gd.open = !!st['g:' + c.category + '/' + g.name];
      const sum = document.createElement('summary');
      sum.innerHTML = `<span>${esc(g.name)}</span>`;
      if (c.category !== '분류 없음') {
        const add = document.createElement('button');
        add.className = 'add-page';
        add.title = '이 분류에 새 페이지';
        add.textContent = '+';
        add.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); createPage(c.category, g.name); });
        sum.appendChild(add);
      }
      gd.appendChild(sum);
      gd.addEventListener('toggle', () => { const s2 = tocState(); s2['g:' + c.category + '/' + g.name] = gd.open; saveTocState(s2); });
      for (const slug of g.pages) {
        const p = S.pages[slug];
        if (!p) continue;
        const a = document.createElement('a');
        a.className = 'toc-page';
        a.href = pageHref(slug);
        a.dataset.slug = slug;
        a.innerHTML = `<span class="icon">${esc(p.meta.icon || '📄')}</span><span class="name">${esc(p.meta.title)}</span>`;
        gd.appendChild(a);
      }
      cd.appendChild(gd);
    }
    box.appendChild(cd);
  }
  markActive();
}

async function createPage(category, group) {
  const title = prompt(`「${group}」에 만들 새 페이지 제목`);
  if (!title || !title.trim()) return;
  const res = await fetch('/api/page', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, category, group }) });
  const data = await res.json();
  if (!res.ok) return alert(data.error || '만들지 못했어요');
  await loadData();
  location.hash = pageHref(data.slug);
}

/* =========================================================
   홈
   ========================================================= */
// 사이트 전체에서 초록 밑줄(자동 링크)로 보이는 단어 수. 페이지를 실제로 그릴 때와 같은 방식으로 그려서 센다
function countAutolinks() {
  let n = 0;
  for (const slug of S.order) {
    const p = docOf(slug);
    if (p) n += renderPageBlocks(p).querySelectorAll('a.autolink').length;
  }
  return n;
}

// 홈 화면 대분류 접힘 상태 (이 브라우저에만 저장한다, 기본값: 모두 펼침)
function getCollapsedCats() {
  try {
    const arr = JSON.parse(localStorage.getItem('collapsedHomeCats') || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}
function setCollapsedCats(arr) {
  try { localStorage.setItem('collapsedHomeCats', JSON.stringify(arr)); } catch { /* 무시 */ }
}

function showHome() {
  const main = $('#main');
  const nSec = S.sectionIndex.filter((s) => s.sec.title).length;
  const todos = collectTodos();
  const nLinks = countAutolinks();
  const collapsed = new Set(getCollapsedCats());
  const todoBySlug = new Map();
  for (const t of todos) todoBySlug.set(t.slug, (todoBySlug.get(t.slug) || 0) + 1);
  let html = `<div class="page-wrap"><div class="page-head"><span class="page-icon">📘</span><h1>유찬위키</h1></div>
    <div class="home-stats">
      <div class="stat" data-stat="pages"><b>${S.order.length}</b><span>페이지</span></div>
      <div class="stat" data-stat="sections"><b>${nSec}</b><span>섹션</span></div>
      <a class="stat" data-stat="todos" href="#/todo" style="color:inherit;text-decoration:none"><b>${todos.length}</b><span>미작성 항목</span></a>
      <div class="stat" data-stat="links" title="본문에서 초록 밑줄로 다른 설명에 연결된 단어의 수 (같은 용어는 페이지마다 처음 한 번만 연결된다)"><b>${nLinks}</b><span>연결된 단어</span></div>
    </div>`;
  for (const c of S.toc) {
    let catPages = 0;
    let catSecs = 0;
    let catTodos = 0;
    for (const g of c.groups) {
      for (const slug of g.pages) {
        const p = S.pages[slug];
        if (!p) continue;
        catPages++;
        catSecs += p.sections.filter((s) => s.title).length;
        catTodos += todoBySlug.get(slug) || 0;
      }
    }
    const isCollapsed = collapsed.has(c.category);
    html += `<div class="home-cat${isCollapsed ? ' collapsed' : ''}" data-cat="${esc(c.category)}">
      <div class="home-cat-head">
        <h2>${esc(c.category)}</h2>
        <div class="home-cat-stats">
          <span>페이지 <b>${catPages}</b></span>
          <span>섹션 <b>${catSecs}</b></span>
          <span>미작성 항목 <b>${catTodos}</b></span>
        </div>
        <button type="button" class="home-cat-toggle" aria-expanded="${String(!isCollapsed)}" aria-label="${esc(c.category)} ${isCollapsed ? '펼치기' : '접기'}" title="${isCollapsed ? '펼치기' : '접기'}">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
        </button>
      </div>
      <div class="home-groups">`;
    for (const g of c.groups) {
      html += `<div class="home-group"><h3>${esc(g.name)}</h3>`;
      for (const slug of g.pages) {
        const p = S.pages[slug];
        if (p) html += `<a href="${pageHref(slug)}">${esc(p.meta.icon || '📄')} ${esc(p.meta.title)}</a>`;
      }
      html += '</div>';
    }
    html += '</div></div>';
  }
  main.innerHTML = html + '</div>';
  main.querySelectorAll('.home-cat-toggle').forEach((btn) => {
    btn.addEventListener('click', () => {
      const catEl = btn.closest('.home-cat');
      const name = catEl.dataset.cat;
      const nowCollapsed = catEl.classList.toggle('collapsed');
      btn.setAttribute('aria-expanded', String(!nowCollapsed));
      btn.setAttribute('aria-label', `${name} ${nowCollapsed ? '펼치기' : '접기'}`);
      btn.title = nowCollapsed ? '펼치기' : '접기';
      if (nowCollapsed) collapsed.add(name);
      else collapsed.delete(name);
      setCollapsedCats([...collapsed]);
    });
  });
}

/* =========================================================
   통계: wiki/stats.md 의 날짜별 기록을 카드 네 장으로 보여 준다
   ========================================================= */
// good: 늘면 좋은 값은 1, 줄면 좋은 값은 -1 (표의 열 순서와 같다)
const STAT_CARDS = [{ label: '페이지', good: 1 }, { label: '섹션', good: 1 }, { label: '미작성 항목', good: -1 }, { label: '연결된 단어', good: 1 }];

function parseStats(text) {
  const re = /^\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|/gm;
  return [...String(text).matchAll(re)].map((m) => ({ date: m[1], values: m.slice(2).map(Number) })).sort((a, b) => a.date.localeCompare(b.date));
}

const shortDate = (d) => d.slice(5).replace('-', '/');

// 추이선 좌표. 값이 모두 같으면 가운데에, 기록이 하나뿐이면 점 하나만 찍는다
function sparkPoints(values) {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  return values.map((v, i) => ({
    x: values.length === 1 ? 140 : 8 + (i * 264) / (values.length - 1),
    y: hi === lo ? 35 : 58 - ((v - lo) / (hi - lo)) * 46,
  }));
}

function statCard(rows, col) {
  const { label, good } = STAT_CARDS[col];
  const values = rows.map((r) => r.values[col]);
  const pts = sparkPoints(values);
  const line = pts.map((p) => p.x + ',' + p.y).join(' ');
  const last = pts[pts.length - 1];
  const diff = values.length > 1 ? values[values.length - 1] - values[values.length - 2] : null;
  const delta = diff === null ? '' : diff === 0 ? '<span class="delta">변화 없음</span>'
    : `<span class="delta ${diff * good > 0 ? 'good' : 'bad'}">${diff > 0 ? '▲' : '▼'} ${Math.abs(diff)}</span>`;
  // 기록이 많아지면 중간 점은 빼고 선만 보여 준다
  const dots = pts.length <= 31 ? pts.slice(0, -1).map((p) => `<circle cx="${p.x}" cy="${p.y}" r="2.5"/>`).join('') : '';
  const aria = rows.map((r, i) => `${shortDate(r.date)} ${values[i]}`).join(', ');
  return `<div class="stat-card" data-col="${col}">
    <div class="sc-label">${label}</div>
    <div class="sc-now"><b>${values[values.length - 1]}</b>${delta}<span class="sc-readout"></span></div>
    <svg viewBox="0 0 280 66" role="img" aria-label="${label} 추이: ${aria}">
      ${pts.length > 1 ? `<polygon points="8,64 ${line} 272,64"/><polyline points="${line}"/>` : ''}
      ${dots}<circle cx="${last.x}" cy="${last.y}" r="4"/><circle class="sc-hover" r="5" hidden/>
    </svg></div>`;
}

function showStats() {
  const main = $('#main');
  const rows = parseStats(S.stats || '');
  let body;
  if (S.stats === undefined) body = '<p class="set-hint">통계를 불러오지 못했어요. 위키 서버를 껐다가 다시 켜 보세요(서버가 새 버전이어야 합니다).</p>';
  else if (!rows.length) body = '<p class="set-hint">아직 기록이 없어요. 「유찬위키 최신화」를 하면 여기에 쌓여요.</p>';
  else {
    const prev = rows.length > 1 ? ` · 증감은 직전 기록(${shortDate(rows[rows.length - 2].date)})과 비교` : '';
    body = `<div class="stats-grid">${STAT_CARDS.map((_, i) => statCard(rows, i)).join('')}</div>
      <p class="set-hint">마지막 기록 ${rows[rows.length - 1].date}${prev} · 「유찬위키 최신화」를 할 때마다 쌓여요. 그래프에 마우스를 올리면 그날 값이 보여요.</p>`;
  }
  main.innerHTML = `<div class="page-wrap"><div class="page-head"><span class="page-icon">📊</span><h1>통계</h1></div>${body}</div>`;

  // 그래프 위에서 가장 가까운 날짜의 값을 보여 준다
  main.querySelectorAll('.stat-card').forEach((card) => {
    const values = rows.map((r) => r.values[+card.dataset.col]);
    const pts = sparkPoints(values);
    const svg = card.querySelector('svg');
    const mark = card.querySelector('.sc-hover');
    const readout = card.querySelector('.sc-readout');
    svg.addEventListener('pointermove', (e) => {
      const box = svg.getBoundingClientRect();
      const x = ((e.clientX - box.left) / box.width) * 280;
      let i = 0;
      pts.forEach((p, k) => { if (Math.abs(p.x - x) < Math.abs(pts[i].x - x)) i = k; });
      mark.setAttribute('cx', pts[i].x);
      mark.setAttribute('cy', pts[i].y);
      mark.removeAttribute('hidden');
      readout.textContent = `${shortDate(rows[i].date)} · ${values[i]}`;
    });
    svg.addEventListener('pointerleave', () => { mark.setAttribute('hidden', ''); readout.textContent = ''; });
  });
}

/* =========================================================
   설정
   ========================================================= */
// 최신화 스킬이 읽는 값 (wiki/settings.json). 기본값은 서버가 알려 준다
const SKILL_SETTINGS = [
  { key: 'maxPagesPerGroup', type: 'number', unit: '페이지', label: '한 소분류에 둘 최대 페이지 수', desc: '넘으면 최신화 때 새 소분류를 만들거나 페이지를 옮겨 이 수 이하로 맞춥니다.' },
  { key: 'maxGroupsPerCategory', type: 'number', unit: '소분류', label: '대분류 안의 최대 소분류 수', desc: '넘으면 최신화 때 비슷한 소분류를 합치거나 대분류를 나눠 이 수 이하로 맞춥니다.' },
  { key: 'maxLinesPerPage', type: 'number', unit: '줄', label: '한 페이지에 들어갈 최대 줄 수', desc: '넘으면 최신화 때 섹션 단위로 두세 페이지로 나눕니다.' },
  { key: 'maxNameWords', type: 'number', unit: '단어', label: '소분류·새 페이지 이름의 최대 단어 수', desc: '새로 짓는 이름의 길이 기준입니다.' },
  { key: 'allowMiddleDot', type: 'bool', label: '이름에 · 기호 허용', desc: '끄면 「그래픽·리소스」 같은 이름을 만들지 않습니다.' },
  { key: 'allowSubheadingNumbers', type: 'bool', label: '소제목 앞 번호(1. 2.) 허용', desc: '끄면 소제목 앞의 번호를 떼고 새로 붙이지 않습니다.' },
  { key: 'askBeforeStructureChange', type: 'bool', label: '구조를 바꾸기 전에 물어보기', desc: '끄면 새 페이지·소분류·페이지 나누기를 묻지 않고 알아서 합니다.' },
];

// 코드 블록과 인라인 코드 밖에 있는 **굵게** 의 개수 (코드 안의 ** 는 거듭제곱·경로 패턴이라 세지 않는다)
function countBold(body) {
  let fence = false;
  let n = 0;
  for (const line of body.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; continue; }
    if (!fence) n += (line.replace(/`[^`]*`/g, '').match(/\*\*[^*\n]+\*\*/g) || []).length;
  }
  return n;
}

// 지금 위키가 설정값을 지키고 있는지 센다
function checkWiki(v) {
  const links = (list) => list.map((x) => `<a href="${x.href || pageHref(x.slug)}">${esc(x.label)}</a>`).join(' · ');
  const texts = (list) => list.map(esc).join(' · ');
  const rows = [];
  const add = (title, count, listHtml) => rows.push(`<div class="chk ${count ? 'bad' : 'ok'}"><b>${count ? '⚠' : '✓'} ${esc(title)}</b> <span>${count ? count + '개' : '이상 없음'}</span>${count ? `<div class="chk-list">${listHtml}</div>` : ''}</div>`);
  const groups = S.toc.flatMap((c) => c.groups);
  const long = S.order.filter((s) => (S.lines[s] || 0) > v.maxLinesPerPage).map((s) => ({ slug: s, label: `${S.pages[s].meta.title} (${S.lines[s]}줄)` }));
  add(`${v.maxLinesPerPage}줄을 넘는 페이지`, long.length, links(long));
  const big = groups.filter((g) => g.pages.length > v.maxPagesPerGroup);
  add(`${v.maxPagesPerGroup}페이지를 넘는 소분류`, big.length, texts(big.map((g) => `${g.name} (${g.pages.length})`)));
  const crowded = S.toc.filter((c) => c.groups.length > v.maxGroupsPerCategory);
  add(`소분류가 ${v.maxGroupsPerCategory}개를 넘는 대분류`, crowded.length, texts(crowded.map((c) => `${c.category} (${c.groups.length})`)));
  if (!v.allowSubheadingNumbers) {
    const num = S.order.filter((s) => S.pages[s].sections.some((x) => x.subs.some((t) => /^\d+(\.\d+)*[.)]\s/.test(String(t).trim())))).map((s) => ({ slug: s, label: S.pages[s].meta.title }));
    add('번호가 붙은 소제목이 있는 페이지', num.length, links(num));
  }
  if (!v.allowMiddleDot) {
    const dots = groups.filter((g) => g.name.includes('·'));
    add('이름에 · 가 있는 소분류', dots.length, texts(dots.map((g) => g.name)));
  }
  const wordy = groups.filter((g) => g.name.split(/\s+/).length > v.maxNameWords);
  add(`${v.maxNameWords}단어를 넘는 소분류 이름`, wordy.length, texts(wordy.map((g) => g.name)));
  // 위키에는 볼드체를 쓰지 않는다. 페이지와 정리과제를 모두 본다
  const bold = [
    ...S.order.map((s) => ({ href: pageHref(s), title: S.pages[s].meta.title, n: countBold(S.pages[s].body) })),
    ...taskList().map((t) => ({ href: taskHref(t.name), title: t.meta.title, n: countBold(t.body) })),
  ].filter((x) => x.n).map((x) => ({ href: x.href, label: `${x.title} (${x.n}곳)` }));
  add('볼드체(**)가 있는 페이지', bold.length, links(bold));
  return rows.join('');
}

async function showSettings() {
  const main = $('#main');
  main.innerHTML = `<div class="page-wrap settings-page"><div class="page-head"><span class="page-icon">⚙️</span><h1>설정</h1></div>
    <section class="set-sec"><h2>보기</h2>
      <div class="set-row"><div class="set-label"><b>화면 모드</b><small>밝은 화면과 어두운 화면 중에서 고릅니다. 이 브라우저에만 저장됩니다.</small></div>
        <div class="seg" id="theme-seg" role="radiogroup" aria-label="화면 모드">${THEMES.map((t) => `<button type="button" role="radio" data-v="${t.v}" title="${esc(t.desc)}">${t.label}</button>`).join('')}</div></div>
      <div class="set-row"><div class="set-label"><b>가로 너비</b><small>글 영역(이미지 포함)이 차지하는 너비입니다. 이 브라우저에만 저장됩니다.</small></div>
        <div class="seg" id="width-seg" role="radiogroup" aria-label="가로 너비">${WIDTHS.map((w) => `<button type="button" role="radio" data-v="${w.v}" title="${esc(w.desc)}">${w.label}</button>`).join('')}</div></div>
      <p class="set-hint" id="width-hint"></p>
    </section>
    ${STATIC ? '' : `<section class="set-sec" id="code-lang-sec"><h2>코드 언어 드롭다운</h2>
      <p class="set-hint">로컬호스트 에디터의 코드 블록 언어 드롭다운에 보일 언어를 고릅니다. 체크를 해제한 언어는 드롭다운에서 숨겨집니다(이미 적용된 코드 블록은 유지). 이 브라우저에만 저장됩니다.</p>
      <div class="lang-chips" id="lang-chips"></div>
    </section>
    <section class="set-sec" id="skill-sec"><h2>최신화 규칙</h2><p class="set-hint">불러오는 중…</p></section>`}</div>`;
  const themeSeg = $('#theme-seg');
  const drawTheme = () => {
    const cur = getTheme();
    themeSeg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === cur)));
  };
  themeSeg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { applyTheme(b.dataset.v); drawTheme(); } });
  drawTheme();
  const seg = $('#width-seg');
  const drawWidth = () => {
    const cur = getWidth();
    seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === cur)));
    $('#width-hint').textContent = WIDTHS.find((w) => w.v === cur).desc;
  };
  seg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { applyWidth(b.dataset.v); drawWidth(); } });
  drawWidth();
  if (STATIC) return;

  const langChips = $('#lang-chips');
  if (langChips) {
    const hidden = new Set(getHiddenCodeLangs());
    langChips.innerHTML = CODE_LANGS.filter((l) => l.token).map((l) =>
      `<label class="lang-chip"><input type="checkbox" value="${esc(l.token)}"${hidden.has(l.token) ? '' : ' checked'}><span>${esc(l.label)}</span></label>`
    ).join('');
    langChips.addEventListener('change', (e) => {
      const cb = e.target;
      if (cb.type !== 'checkbox') return;
      if (cb.checked) hidden.delete(cb.value);
      else hidden.add(cb.value);
      setHiddenCodeLangs([...hidden]);
    });
  }

  const sec = $('#skill-sec');
  let data;
  try {
    const res = await fetch('/api/settings', { cache: 'no-store' });
    data = await res.json();
    if (!res.ok || !data.values) throw new Error('bad response');
  } catch { sec.innerHTML = '<h2>최신화 규칙</h2><p class="set-hint">설정을 불러오지 못했어요. 위키 서버를 껐다가 다시 켜 보세요(서버가 새 버전이어야 합니다).</p>'; return; }
  if (!$('#skill-sec')) return; // 그새 다른 화면으로 넘어갔다
  let values = data.values;
  const control = (d) => d.type === 'bool'
    ? `<label class="switch"><input type="checkbox" data-k="${d.key}"${values[d.key] ? ' checked' : ''}><span></span></label>`
    : `<span class="num"><input type="number" data-k="${d.key}" value="${values[d.key]}" step="1"> ${esc(d.unit)}</span>`;
  sec.innerHTML = `<h2>최신화 규칙</h2>
    <p class="set-hint">「유찬위키 최신화」 스킬이 작업 전에 <code>wiki/settings.json</code> 의 이 값들을 읽고 그대로 따릅니다. 바꾸면 바로 저장됩니다. <span class="save-status" id="set-status"></span></p>
    ${SKILL_SETTINGS.map((d) => `<div class="set-row"><div class="set-label"><b>${esc(d.label)}</b><small>${esc(d.desc)}</small></div>${control(d)}</div>`).join('')}
    <div class="set-row"><div class="set-label"><small>모든 값을 처음 값으로 되돌립니다.</small></div><button type="button" class="btn" id="set-reset">기본값으로</button></div>
    <h3 class="chk-title">지금 위키 점검</h3><div id="chk">${checkWiki(values)}</div>`;
  const status = $('#set-status');
  const save = async (next) => {
    status.textContent = '저장 중…';
    try {
      const res = await fetch('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next) });
      if (!res.ok) throw new Error(res.status);
      values = (await res.json()).values;
      sec.querySelectorAll('[data-k]').forEach((el) => { if (el.type === 'checkbox') el.checked = !!values[el.dataset.k]; else el.value = values[el.dataset.k]; });
      $('#chk').innerHTML = checkWiki(values);
      status.textContent = '저장됨';
    } catch { status.textContent = '저장 실패'; }
  };
  sec.addEventListener('change', (e) => {
    const el = e.target.closest('[data-k]');
    if (!el) return;
    save({ ...values, [el.dataset.k]: el.type === 'checkbox' ? el.checked : el.value });
  });
  $('#set-reset').addEventListener('click', () => save({ ...data.defaults }));
}

/* =========================================================
   페이지 보기
   ========================================================= */
function showPage(slug, sid, samePageView) {
  const main = $('#main');
  const p = docOf(slug);
  const task = isTaskKey(slug);
  if (!p) { main.innerHTML = `<div class="page-wrap"><p class="notfound">페이지를 찾을 수 없어요: ${esc(slug.replace(/^@/, ''))}</p></div>`; return; }
  const current = main.querySelector('.page-wrap[data-slug]');
  if (!(samePageView && current && current.dataset.slug === slug)) {
    const wrap = document.createElement('div');
    wrap.className = 'page-wrap' + (task ? ' task-page' : '');
    wrap.dataset.slug = slug;
    const actions = STATIC ? '' : task
      ? '<span class="save-status" id="save-status"></span><button class="btn primary" id="next-day-btn" title="마지막 일차 다음 번호로 빈 일차를 만든다">＋ 다음 일차</button>'
      : '<span class="save-status" id="save-status"></span><button class="btn" id="edit-btn" title="마크다운 원본 전체를 편집 (E)">원본 편집</button>';
    wrap.innerHTML = `<div class="crumbs">${task ? '정리과제' : esc(p.category) + ' › ' + esc(p.group)}</div>
      <div class="page-head"><span class="page-icon">${esc(p.meta.icon || (task ? '📋' : '📄'))}</span><h1>${esc(p.meta.title)}</h1>
      <div class="actions">${actions}</div></div>`;
    if (task) {
      const n = p.items ? p.items.filter((x) => x.status === 'new' || x.status === 'found').length : 0;
      const info = document.createElement('div');
      info.className = 'task-info';
      info.textContent = n ? `위키에 아직 반영하지 않은 항목 ${n}개 · ✓ 표시는 위키에 연결된 항목` : '모든 항목이 위키에 연결되어 있어요';
      wrap.appendChild(info);
    }
    const body = document.createElement('div');
    body.className = 'page-body' + (STATIC ? '' : ' editable');
    body.appendChild(renderPageBlocks(p));
    wrap.appendChild(body);
    if (!STATIC) bindBlockEditing(body, slug);
    // 이 페이지를 가리키는 정리과제 일차
    const back = !task && S.backlinks[slug];
    if (back && back.length) {
      const el = document.createElement('div');
      el.className = 'page-source';
      el.innerHTML = '📋 정리과제: ' + back.map((x) => `<a class="wikilink tasklink" href="${taskHref(x.name, x.day ? sectionId(x.day) : null)}">${esc(x.name)}${x.day ? ' ' + esc(x.day) : ''}</a>`).join(' · ');
      wrap.appendChild(el);
    }
    if (p.meta.source && !(back && back.length)) { // 정리과제 연결이 있으면 옛 출처는 감춘다
      const src = document.createElement('div');
      src.className = 'page-source md';
      src.innerHTML = (p.meta.source.includes('[[') ? '원본: ' : '출처: ') + md.renderInline(preprocess(p.meta.source));
      src.querySelectorAll('a[href^="http"]').forEach((a) => { a.target = '_blank'; a.rel = 'noopener'; });
      wrap.appendChild(src);
    }
    main.innerHTML = '';
    main.appendChild(wrap);
    $('#edit-btn')?.addEventListener('click', () => { location.hash = '#/edit/' + encodeURIComponent(slug); });
    $('#next-day-btn')?.addEventListener('click', () => addNextDay(slug));
    document.title = p.meta.title + ' - 유찬위키';
  }
  if (sid) {
    const target = document.getElementById(sid);
    if (target) {
      target.scrollIntoView({ block: 'start' });
      const box = target.classList.contains('wiki-section') ? target : target;
      box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash');
    }
  } else if (samePageView) main.scrollTop = 0;
}

/* =========================================================
   블록 편집: 페이지 화면에서 문단·목록·표 등을 클릭하면 그 자리에서 고친다
   ========================================================= */
const H1_RE = /^#\s+(.+?)\s*#*\s*$/;
const FENCE_RE = /^\s*(```|~~~)/;
const BOX_OPEN_RE = /^:::(todo|note|toggle)\b/;
const LIST_RE = /^\s*([-*+]|\d+\.)\s/;

// 본문을 블록(원본 글자 범위)으로 나눈다. 빈 줄이 블록 경계이고,
// 코드 블록·::: 상자·목록(빈 줄로 띄운 항목 포함)은 통째로 한 블록이다
function splitBlocks(body) {
  const lines = body.split('\n');
  const starts = [];
  let off = 0;
  for (const l of lines) { starts.push(off); off += l.length + 1; }
  const blocks = [];
  const push = (a, b, type) => {
    const start = starts[a];
    const end = starts[b] + lines[b].length;
    blocks.push({ start, end, type, text: body.slice(start, end) });
  };
  const breaker = (l) => FENCE_RE.test(l) || BOX_OPEN_RE.test(l) || /^#{1,6}\s/.test(l);
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (FENCE_RE.test(l)) {
      let j = i + 1;
      while (j < lines.length && !FENCE_RE.test(lines[j])) j++;
      j = Math.min(j, lines.length - 1);
      push(i, j, 'fence'); i = j + 1; continue;
    }
    if (BOX_OPEN_RE.test(l)) {
      let depth = 1;
      let fence = false;
      let j = i + 1;
      for (; j < lines.length; j++) {
        if (FENCE_RE.test(lines[j])) fence = !fence;
        if (fence) continue;
        if (BOX_OPEN_RE.test(lines[j])) depth++;
        else if (/^:::[ \t]*$/.test(lines[j]) && --depth === 0) break;
      }
      j = Math.min(j, lines.length - 1);
      push(i, j, 'box'); i = j + 1; continue;
    }
    if (H1_RE.test(l)) { push(i, i, 'h1'); i++; continue; }
    if (/^#{2,6}\s/.test(l)) { push(i, i, 'heading'); i++; continue; }
    const isList = LIST_RE.test(l);
    let j = i;
    for (;;) {
      if (j + 1 < lines.length && lines[j + 1].trim() && !breaker(lines[j + 1])) { j++; continue; }
      // 목록은 빈 줄 뒤에 이어지는 항목·들여쓴 줄까지 한 블록으로 본다
      if (isList && j + 1 < lines.length && !lines[j + 1].trim()) {
        let k = j + 1;
        while (k < lines.length && !lines[k].trim()) k++;
        if (k < lines.length && !FENCE_RE.test(lines[k]) && (LIST_RE.test(lines[k]) || /^\s+\S/.test(lines[k]))) { j = k; continue; }
      }
      break;
    }
    push(i, j, /^\s*\|/.test(l) ? 'table' : isList ? 'list' : 'para');
    i = j + 1;
  }
  return blocks;
}

// 페이지 본문을 블록 단위로 그린다. 모양은 renderPageBody 와 같다
function renderPageBlocks(p) {
  const blocks = splitBlocks(p.body);
  p.blocks = blocks;
  const frag = document.createDocumentFragment();
  const used = new Set();
  const ids = new Set();
  const secs = [];
  let sec = null;
  const newSection = (title, hBlock, bi) => {
    const el = document.createElement('section');
    el.className = 'wiki-section';
    let id = title ? sectionId(title) : 'intro';
    while (ids.has(id)) id += '-';
    ids.add(id);
    el.id = id;
    if (title) {
      const h = document.createElement('h1');
      h.innerHTML = md.renderInline(title);
      h.className = 'blk';
      h.dataset.b = bi;
      el.appendChild(h);
    }
    const body = document.createElement('div');
    body.className = 'md' + (title ? ' section-body' : '');
    el.appendChild(body);
    frag.appendChild(el);
    sec = { el, body, id, title, insertAt: hBlock ? hBlock.end : 0, count: 0 };
    secs.push(sec);
  };
  blocks.forEach((b, i) => {
    if (b.type === 'h1') { newSection(b.text.match(H1_RE)[1].trim(), b, i); return; }
    if (!sec) newSection('', null, -1);
    const d = renderMarkdown(b.text, { editable: !STATIC });
    d.classList.add('blk');
    d.dataset.b = i;
    sec.body.appendChild(d);
    sec.count++;
  });
  for (const s of secs) {
    if (s.title && !s.count) {
      s.body.innerHTML = STATIC
        ? '<p class="empty-section">아직 내용이 없어요.</p>'
        : `<p class="empty-section blk-insert" data-insert="${s.insertAt}">${p.kind === 'task' ? '클릭해서 키워드 쓰기' : '아직 내용이 없어요. 클릭해서 쓰기'}</p>`;
    }
    s.body.querySelectorAll('h2, h3, h4').forEach((h) => { h.id = s.id + '--' + plainInline(h.textContent).trim().replace(/\s+/g, '-'); });
    if (p.kind !== 'task') autolink(s.body, p.slug, s.id, used); // 정리과제는 상태 표시로 대신한다
  }
  if (p.kind === 'task') decorateTask(p, frag);
  if (!STATIC) {
    const add = document.createElement('div');
    add.className = 'blk-insert blk-add';
    add.dataset.insert = p.body.replace(/\s+$/, '').length;
    add.textContent = '＋ 여기를 눌러 내용 추가';
    frag.appendChild(add);
  }
  return frag;
}

// 지금 고치는 블록: { slug, start, end, insert, orig, ta, wrap }
S.blk = null;
let pointerDown = false;
document.addEventListener('mousedown', () => { pointerDown = true; }, true);
document.addEventListener('mouseup', () => { pointerDown = false; }, true);

function setSaveStatus(msg) { const el = $('#save-status'); if (el) el.textContent = msg; }

async function savePageBody(slug, body) {
  const p = docOf(slug);
  const raw = buildRaw(p.meta, body);
  if (isTaskKey(slug)) S.tasks[slug.slice(1)] = parseTask(slug.slice(1), raw);
  else S.pages[slug] = parsePage(slug, raw);
  rebuildIndexes();
  setSaveStatus('저장 중…');
  try {
    const res = await fetch('/api/page/' + encodeURIComponent(isTaskKey(slug) ? slug.slice(1) : slug) + (isTaskKey(slug) ? '?kind=task' : ''), {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: raw }),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.status);
    setSaveStatus('저장됨 ' + new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }));
  } catch (err) {
    setSaveStatus('저장 실패');
    alert('저장하지 못했어요: ' + err.message);
  }
}

// 고치던 블록을 원본에 반영하고 저장한다.
// 돌려주는 map(off) 는 바뀌기 전 원본 위치를 바뀐 뒤 위치로 옮겨 준다
function commitBlock() {
  const ed = S.blk;
  if (!ed) return { changed: false, map: (o) => o };
  S.blk = null;
  const p = docOf(ed.slug);
  const body = p.body;
  const text = ed.ta.value.replace(/\s+$/, '');
  let a = ed.start;
  let b = ed.end;
  let s;
  if (ed.insert) {
    if (!text.trim() || /^[-*+]$/.test(text.trim())) return { changed: false, map: (o) => o };
    s = (a > 0 ? '\n\n' : '') + text + (a === 0 && body.trim() ? '\n\n' : '');
  } else if (!text.trim()) {
    while (a > 0 && body[a - 1] === '\n') a--; // 앞의 빈 줄까지 함께 지운다
    s = '';
  } else {
    if (text === ed.orig.replace(/\s+$/, '')) return { changed: false, map: (o) => o };
    s = text;
  }
  const next = body.slice(0, a) + s + body.slice(b);
  const delta = s.length - (b - a);
  savePageBody(ed.slug, next);
  return { changed: true, map: (o) => (o >= b ? o + delta : o) };
}

function rerenderPageBody(slug) {
  const body = $('.page-body');
  const p = docOf(slug);
  if (!body || !p || $('.page-wrap')?.dataset.slug !== slug) return;
  body.innerHTML = '';
  body.appendChild(renderPageBlocks(p));
  hideTip();
}

// 원본 위치(off)에서 시작하는 블록 번호
const blockAt = (p, off) => p.blocks.findIndex((b) => b.start === off);

// 클릭한 자리에 가까운 원본 위치를 찾는다 (못 찾으면 끝)
function caretFromClick(e, text) {
  const r = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
  if (!r || r.startContainer.nodeType !== 3) return text.length;
  const before = r.startContainer.data.slice(0, r.startOffset);
  for (let n = Math.min(12, before.length); n >= 3; n--) {
    const snip = before.slice(-n);
    const i = text.indexOf(snip);
    if (i >= 0 && text.indexOf(snip, i + 1) < 0) return i + snip.length;
  }
  return text.length;
}

function startBlockEdit(slug, { index = null, insertAt = null, caret = 'end' } = {}) {
  const root = $('.page-body');
  const p = docOf(slug);
  if (!root || !p) return;
  let start;
  let end;
  let text = '';
  const wrap = document.createElement('div');
  wrap.className = 'blk-edit';
  if (index !== null) {
    const b = p.blocks[index];
    const el = root.querySelector(`[data-b="${index}"]`);
    if (!b || !el) return;
    ({ start, end, text } = b);
    el.replaceWith(wrap);
  } else {
    start = end = insertAt;
    // 새 블록은 insertAt 에서 끝나는 블록 바로 뒤에 놓는다
    const prev = p.blocks.findIndex((b) => b.end === insertAt);
    const prevEl = prev >= 0 ? root.querySelector(`[data-b="${prev}"]`) : null;
    const holder = root.querySelector(`.blk-insert[data-insert="${insertAt}"]`);
    if (holder && holder.classList.contains('empty-section')) holder.replaceWith(wrap);
    else if (prevEl && prevEl.tagName === 'H1') {
      const sb = prevEl.nextElementSibling;
      sb.querySelector('.empty-section')?.remove();
      sb.prepend(wrap);
    } else if (prevEl) prevEl.after(wrap);
    else if (holder) holder.before(wrap);
    else root.prepend(wrap);
  }
  wrap.innerHTML = `<div class="blk-tools">
      <button class="btn" data-ins="bold" title="굵게 (Ctrl+B)"><b>B</b></button>
      <button class="btn" data-ins="code" title="인라인 코드 (Ctrl+E)">\`코드\`</button>
      <button class="btn" data-ins="block" title="코드 블록">코드 블록</button>
      <button class="btn" data-ins="todo" title="미작성 표시">✏️ 미작성</button>
      <button class="btn" data-ins="note" title="강조 상자">💡 메모</button>
      <button class="btn" data-ins="table" title="표 편집기">▦ 표</button>
      <span class="hint">Enter 두 번: 새 블록 · Esc: 완료 · ↑↓: 위아래 블록</span>
    </div><textarea spellcheck="false" rows="1"></textarea>`;
  const ta = wrap.querySelector('textarea');
  // 정리과제에 새로 쓸 때는 글머리표를 미리 넣어 둔다
  ta.value = index === null && docOf(slug).kind === 'task' ? '- ' : text;
  const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 2 + 'px'; };
  const markDirty = () => { fit(); };
  S.blk = { slug, start, end, insert: index === null, orig: text, ta, wrap };

  wrap.querySelectorAll('[data-ins]').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => e.preventDefault()); // 입력칸 포커스를 잃지 않게
    btn.addEventListener('click', () => {
      if (btn.dataset.ins === 'table') openTableEditor(ta, markDirty);
      else { insertSnippet(ta, btn.dataset.ins); fit(); ta.focus(); }
    });
  });
  ta.addEventListener('input', fit);
  ta.addEventListener('paste', (e) => {
    const plain = plainPaste;
    plainPaste = false;
    if (!plain && pasteTable(e, ta, markDirty)) return;
    pasteImage(e, ta, slug, markDirty);
  });
  ta.addEventListener('keydown', (e) => blockKeys(e, ta, slug, markDirty));
  ta.addEventListener('blur', () => {
    const done = () => {
      if (S.blk?.ta !== ta) return;
      if (!document.hasFocus() || $('.modal-back')) return; // 다른 창으로 갔거나 표 편집기를 연 경우
      if (document.activeElement === ta) return;
      if (document.activeElement?.closest('.code-head')) return; // 언어 드롭다운을 누른 경우
      finishBlockEdit(slug);
    };
    // 링크를 누르는 중이면 클릭이 끝난 뒤에 마친다 (먼저 다시 그리면 클릭이 사라진다)
    if (pointerDown) document.addEventListener('mouseup', () => setTimeout(done, 0), { once: true });
    else setTimeout(done, 0);
  });
  fit();
  ta.focus();
  const pos = caret === 'start' ? 0 : caret === 'end' ? ta.value.length : caret;
  ta.setSelectionRange(pos, pos);
}

function finishBlockEdit(slug) {
  const scroll = $('#main').scrollTop;
  commitBlock();
  rerenderPageBody(slug);
  $('#main').scrollTop = scroll;
}

// 고치던 블록을 마치고 다른 블록(원본 위치 off 기준)을 고치기 시작한다
function moveBlockEdit(slug, { off = null, insertAfterEnd = null, caret = 'end', prevOf = null }) {
  const scroll = $('#main').scrollTop;
  const { map } = commitBlock();
  rerenderPageBody(slug);
  $('#main').scrollTop = scroll;
  const p = docOf(slug);
  if (insertAfterEnd !== null) {
    const at = map(insertAfterEnd);
    startBlockEdit(slug, { insertAt: p.blocks.some((b) => b.end === at) ? at : p.body.replace(/\s+$/, '').length });
    return;
  }
  let i = off !== null ? blockAt(p, map(off)) : -1;
  if (prevOf !== null) {
    const at = map(prevOf);
    i = -1;
    p.blocks.forEach((b, k) => { if (b.end <= at) i = k; });
  }
  if (i >= 0) startBlockEdit(slug, { index: i, caret });
}

function blockKeys(e, ta, slug, markDirty) {
  const ed = S.blk;
  if (!ed) return;
  const mod = e.ctrlKey || e.metaKey;
  const { selectionStart: s, selectionEnd: end, value } = ta;
  if (e.key === 'Escape' || (mod && e.key.toLowerCase() === 's') || (mod && e.key === 'Enter')) {
    e.preventDefault();
    finishBlockEdit(slug);
    return;
  }
  const p = docOf(slug);
  const inCode = /^\s*(```|~~~|:::)/.test(value);
  // 끝에서 빈 줄에 Enter → 이 블록을 마치고 아래에 새 블록
  if (e.key === 'Enter' && !e.shiftKey && !mod && !e.isComposing && s === end && s === value.length && !inCode && /\n[ \t]*$/.test(value) && value.trim()) {
    e.preventDefault();
    ta.value = value.replace(/\s+$/, '');
    const endOff = ed.insert ? null : ed.end;
    if (ed.insert) {
      // 새로 쓰던 블록: 저장한 뒤 그 블록 끝 뒤에 또 새 블록
      const at = ed.start;
      const add = (at > 0 ? 2 : 0) + ta.value.length;
      commitBlock();
      rerenderPageBody(slug);
      startBlockEdit(slug, { insertAt: at + add });
      return;
    }
    moveBlockEdit(slug, { insertAfterEnd: endOff });
    return;
  }
  // 빈 블록에서 Backspace → 블록을 지우고 위 블록으로
  if (e.key === 'Backspace' && !value && !mod) {
    e.preventDefault();
    moveBlockEdit(slug, { prevOf: ed.start, caret: 'end' });
    return;
  }
  if (!mod && !e.shiftKey && !e.altKey && s === end) {
    if (e.key === 'ArrowUp' && !value.slice(0, s).includes('\n')) {
      e.preventDefault();
      moveBlockEdit(slug, { prevOf: ed.start, caret: 'end' });
      return;
    }
    if (e.key === 'ArrowDown' && !value.slice(s).includes('\n')) {
      const nextBlock = p.blocks.find((b) => b.start >= ed.end && !(ed.insert && b.start === ed.start));
      if (nextBlock) { e.preventDefault(); moveBlockEdit(slug, { off: nextBlock.start, caret: 'start' }); }
      return;
    }
  }
  editorKeys(e, ta, markDirty);
}

function bindBlockEditing(root, slug) {
  // 다른 블록을 누르면 지금 블록을 마치고 그 블록을 고친다
  root.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.target.closest('.blk-edit, a, summary, button, input, textarea, select, .code-head, .img-head')) return;
    const blk = e.target.closest('[data-b], .blk-insert');
    if (!blk || !S.blk) return;
    e.preventDefault();
    const p = docOf(slug);
    if (blk.dataset.insert !== undefined) {
      const at = +blk.dataset.insert;
      const { map } = commitBlock();
      rerenderPageBody(slug);
      startBlockEdit(slug, { insertAt: map(at) });
      return;
    }
    const b = p.blocks[+blk.dataset.b];
    moveBlockEdit(slug, { off: b.start, caret: caretFromClick(e, b.text) });
  });
  root.addEventListener('click', (e) => {
    if (S.blk || e.button !== 0) return;
    if (e.target.closest('a, summary, button, input, textarea, select, .code-head, .img-head, .blk-edit')) return;
    if (String(window.getSelection())) return; // 글자를 드래그해 고른 경우
    const blk = e.target.closest('[data-b], .blk-insert');
    if (!blk) return;
    if (blk.dataset.insert !== undefined) { startBlockEdit(slug, { insertAt: +blk.dataset.insert }); return; }
    const i = +blk.dataset.b;
    startBlockEdit(slug, { index: i, caret: caretFromClick(e, docOf(slug).blocks[i].text) });
  });
  // 코드 블록 위 드롭다운으로 언어를, 이미지 위 드롭다운으로 크기·정렬을 바꾸면 마크다운 글을 고쳐 저장한다
  const patchBlock = (blkEl, next) => {
    const { start, end } = docOf(slug).blocks[+blkEl.dataset.b];
    const { map } = commitBlock(); // 다른 블록을 고치던 중이면 먼저 저장 (글자 위치가 밀릴 수 있다)
    const body = docOf(slug).body;
    const scroll = $('#main').scrollTop;
    savePageBody(slug, body.slice(0, map(start)) + next + body.slice(map(end)));
    rerenderPageBody(slug);
    $('#main').scrollTop = scroll;
  };
  root.addEventListener('change', (e) => {
    const sel = e.target.closest('select.code-lang, select.img-opt');
    const blkEl = sel && sel.closest('[data-b]');
    if (!blkEl) return;
    const { text } = docOf(slug).blocks[+blkEl.dataset.b];
    let next = text;
    if (sel.classList.contains('code-lang')) {
      const n = [...blkEl.querySelectorAll('.code-block')].indexOf(sel.closest('.code-block'));
      if (n < 0) return;
      next = setFenceLang(text, n, sel.value);
    } else {
      const head = sel.closest('.img-head');
      const n = [...blkEl.querySelectorAll('.img-head')].indexOf(head);
      if (n < 0) return;
      next = setImageOpts(text, n, +head.querySelector('[data-k="size"]').value, head.querySelector('[data-k="align"]').value);
    }
    if (next === text) return;
    patchBlock(blkEl, next);
  });
  // 드롭다운을 열었다가 아무것도 고르지 않고 닫으면, 고치던 블록을 마친다
  root.addEventListener('focusout', (e) => {
    if (!e.target.closest('select.code-lang, select.img-opt')) return;
    setTimeout(() => { if (S.blk && !document.activeElement?.closest('.code-head, .img-head')) finishBlockEdit(slug); }, 0);
  });
}

/* 자동 링크 미리보기 */
const tip = () => $('#preview-tip');
function hideTip() { tip().hidden = true; }
document.addEventListener('mouseover', (e) => {
  const a = e.target.closest('a.autolink');
  if (!a) return;
  const p = S.pages[a.dataset.slug];
  if (!p) return;
  let title = p.meta.title, text = '', path = `${p.category} › ${p.meta.title}`;
  if (a.dataset.sid) {
    const sec = p.sections.find((s) => s.id === a.dataset.sid.split('--')[0]);
    if (sec) { title = plainInline(sec.title); text = plainText(sec.text); }
  } else text = p.sections.map((s) => plainText(s.text)).join(' ');
  text = text.replace(/\s+/g, ' ').trim();
  if (text.length > 220) text = text.slice(0, 220) + '…';
  const t = tip();
  t.innerHTML = `<div class="tip-path">${esc(path)}</div><div class="tip-title">${esc(title)}</div><div>${esc(text || '아직 내용이 없어요.')}</div>`;
  t.hidden = false;
  const r = a.getBoundingClientRect();
  const tw = Math.min(380, window.innerWidth - 20);
  t.style.left = Math.max(10, Math.min(r.left, window.innerWidth - tw - 10)) + 'px';
  const below = r.bottom + 8;
  t.style.top = below + 'px';
  requestAnimationFrame(() => {
    const th = t.getBoundingClientRect().height;
    if (below + th > window.innerHeight - 10) t.style.top = Math.max(10, r.top - th - 8) + 'px';
  });
});
document.addEventListener('mouseout', (e) => { if (e.target.closest('a.autolink')) hideTip(); });

/* =========================================================
   검색
   ========================================================= */
function searchSections(query, cat, titleOnly) {
  const terms = query.split(/\s+/).map(norm).filter(Boolean);
  if (!terms.length) return [];
  const results = [];
  for (const it of S.sectionIndex) {
    if (cat && it.category !== cat) continue;
    let score = 0, ok = true, sub = null;
    // 제목이 검색어와 같거나 "검색어 (영문)" 꼴이면 가장 높게, 검색어로 시작하면 그다음
    const titleScore = (n, t, exact, starts, part) =>
      n === t || n.startsWith(t + '(') ? exact : n.startsWith(t) ? starts : n.includes(t) ? part : 0;
    for (const t of terms) {
      const sPage = titleScore(it.nPage, t, 20, 9, 6);
      const sHead = titleScore(it.nHead, t, 30, 16, 12);
      const hitSub = it.subs.find((s) => s.n.includes(t));
      const sSub = hitSub ? titleScore(hitSub.n.replace(/^\d+[.)]?/, ''), t, 24, 12, 9) : 0;
      const inText = !titleOnly && it.nText.includes(t);
      if (!sPage && !sHead && !sSub && !inText) { ok = false; break; }
      score += sPage + sHead + sSub;
      if (sSub && !sub && sSub >= sHead) sub = hitSub;
      if (inText) score += Math.min(8, it.nText.split(t).length - 1);
    }
    if (ok) results.push({ it, score, sub });
  }
  return results.sort((a, b) => b.score - a.score);
}

// 원문에서 검색어 위치를 찾아 앞뒤를 잘라 보여준다 (띄어쓰기 차이도 허용)
function snippet(text, terms) {
  const flat = text.replace(/\s+/g, ' ');
  let pos = -1, len = 0;
  for (const t of terms) {
    const re = new RegExp([...t].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s?'), 'i');
    const m = flat.match(re);
    if (m) { pos = m.index; len = m[0].length; break; }
  }
  let start = Math.max(0, pos - 50);
  let s = (start > 0 ? '…' : '') + flat.slice(start, start + 170) + (flat.length > start + 170 ? '…' : '');
  if (pos < 0) s = flat.slice(0, 170) + (flat.length > 170 ? '…' : '');
  return highlight(s, terms);
}

function highlight(s, terms) {
  let html = esc(s);
  for (const t of terms) {
    const re = new RegExp('(' + [...esc(t)].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s?') + ')', 'gi');
    html = html.replace(re, '<mark>$1</mark>');
  }
  return html;
}

function showSearch(query, cat, titleOnly) {
  const main = $('#main');
  if (!main.querySelector('.search-page')) {
    main.innerHTML = `<div class="page-wrap search-page">
      <div class="page-head"><span class="page-icon">🔍</span><h1>키워드 검색</h1></div>
      <div class="search-head">
        <input type="search" id="sq" placeholder="검색어 (여러 단어는 모두 포함된 섹션만)" autocomplete="off">
        <select id="scat"><option value="">전체 분류</option>${S.toc.map((c) => `<option>${esc(c.category)}</option>`).join('')}</select>
        <label><input type="checkbox" id="stitle"> 제목·섹션명만</label>
      </div>
      <div class="search-meta" id="smeta"></div>
      <div id="sres"></div></div>`;
    const go = () => {
      const params = new URLSearchParams();
      const qv = $('#sq').value;
      if (qv) params.set('q', qv);
      if ($('#scat').value) params.set('cat', $('#scat').value);
      if ($('#stitle').checked) params.set('t', '1');
      history.replaceState(null, '', '#/search?' + params.toString());
      $('#search-input').value = qv;
      drawResults(qv, $('#scat').value, $('#stitle').checked);
    };
    let timer;
    $('#sq').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(go, 120); });
    $('#scat').addEventListener('change', go);
    $('#stitle').addEventListener('change', go);
    $('#sq').addEventListener('keydown', (e) => moveSelection(e));
  }
  if ($('#sq').value !== query) $('#sq').value = query;
  $('#scat').value = cat;
  $('#stitle').checked = titleOnly;
  drawResults(query, cat, titleOnly);
  $('#sq').focus();
}

function drawResults(query, cat, titleOnly) {
  const terms = query.split(/\s+/).filter(Boolean);
  const box = $('#sres');
  if (!terms.length) {
    $('#smeta').textContent = '';
    box.innerHTML = `<div class="search-tips">
      <p>• 페이지 제목, 섹션 제목, 본문을 모두 찾아요. 제목에서 찾은 결과가 위로 올라와요.</p>
      <p>• 띄어쓰기는 무시해요. 「연결 리스트」로 찾아도 「연결리스트」가 나와요.</p>
      <p>• 여러 단어를 쓰면 모두 들어 있는 섹션만 보여요. (예: <code>스택 메모리</code>)</p>
      <p>• ↑ ↓ 로 고르고 Enter 로 이동해요.</p></div>`;
    return;
  }
  const results = searchSections(query, cat, titleOnly);
  $('#smeta').textContent = `${results.length}개 섹션`;
  const nterms = terms.map((t) => t);
  box.innerHTML = results.slice(0, 200).map(({ it, sub }, i) => `
    <a class="result${i === 0 ? ' sel' : ''}" href="${pageHref(it.slug, sub ? sub.id : it.sec.id)}">
      <div class="r-path">${esc(it.category)} › ${highlight(it.pageTitle, nterms)}${sub && it.heading ? ' › ' + esc(it.heading) : ''}</div>
      <div class="r-title">${sub ? highlight(sub.title, nterms) : it.heading ? highlight(it.heading, nterms) : highlight(it.pageTitle, nterms)}</div>
      <div class="r-snip">${snippet(it.text, nterms)}</div>
    </a>`).join('') || '<p class="notfound">찾는 내용이 없어요.</p>';
}

function moveSelection(e) {
  const items = [...document.querySelectorAll('#sres .result')];
  if (!items.length) return;
  let i = items.findIndex((x) => x.classList.contains('sel'));
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (i >= 0) items[i].classList.remove('sel');
    i = e.key === 'ArrowDown' ? Math.min(items.length - 1, i + 1) : Math.max(0, i - 1);
    items[i].classList.add('sel');
    items[i].scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter' && i >= 0) {
    e.preventDefault();
    location.hash = items[i].getAttribute('href');
  }
}

/* =========================================================
   미작성 항목
   ========================================================= */
function collectTodos() {
  const out = [];
  for (const slug of S.order) {
    const p = S.pages[slug];
    for (const sec of p.sections) {
      if (sec.title && !sec.text.trim()) out.push({ slug, p, sec, kind: 'empty', source: '', body: '' });
      for (const t of sec.todos) out.push({ slug, p, sec, kind: 'todo', source: t.source, body: t.body });
    }
  }
  return out;
}

function updateTodoCount() {
  const n = collectTodos().length;
  $('#todo-count').textContent = n ? String(n) : '';
}

function showTodo(cat) {
  const main = $('#main');
  const all = collectTodos();
  const items = cat ? all.filter((t) => t.p.category === cat) : all;
  const counts = {};
  for (const t of all) counts[t.p.category] = (counts[t.p.category] || 0) + 1;
  let html = `<div class="page-wrap"><div class="page-head"><span class="page-icon">✏️</span><h1>미작성 항목</h1></div>
    <div class="todo-filter">
      <a class="chip${cat ? '' : ' on'}" href="#/todo">전체 ${all.length}</a>
      ${S.toc.filter((c) => counts[c.category]).map((c) => `<a class="chip${cat === c.category ? ' on' : ''}" href="#/todo?cat=${encodeURIComponent(c.category)}">${esc(c.category)} ${counts[c.category]}</a>`).join('')}
    </div>`;
  if (!items.length) html += '<p class="notfound">미작성 항목이 없어요. 🎉</p>';
  let curCat = null, curPage = null;
  for (const t of items) {
    if (t.p.category !== curCat) {
      if (curPage) html += '</div>';
      curPage = null;
      curCat = t.p.category;
      html += `<div class="home-cat"><h2>${esc(curCat)}</h2></div>`;
    }
    if (t.slug !== curPage) {
      if (curPage) html += '</div>';
      curPage = t.slug;
      html += `<div class="todo-page"><h3>${esc(t.p.meta.icon || '📄')} ${esc(t.p.meta.title)}</h3>`;
    }
    const bodyHtml = t.kind === 'empty'
      ? '<div class="t-empty">섹션 제목만 있고 내용이 비어 있어요.</div>'
      : md.render(t.body).replace(/<a /g, '<span ').replace(/<\/a>/g, '</span>');
    html += `<a class="todo-item" href="${pageHref(t.slug, t.sec.id)}"><span class="t-sec">${esc(plainInline(t.sec.title) || '(머리말)')}</span>${t.source ? `<span class="t-src">· ${esc(t.source)}</span>` : ''}${bodyHtml}</a>`;
  }
  if (curPage) html += '</div>';
  main.innerHTML = html + '</div>';
}

/* =========================================================
   편집기
   ========================================================= */
function showEditor(slug) {
  const main = $('#main');
  const p = S.pages[slug];
  if (!p) { main.innerHTML = `<div class="page-wrap"><p class="notfound">페이지를 찾을 수 없어요: ${esc(slug)}</p></div>`; return; }
  const hash = '#/edit/' + encodeURIComponent(slug);
  if (S.editing && S.editing.slug === slug && main.querySelector('.editor-wrap')) return;
  S.editing = { slug, hash, dirty: false, meta: { ...p.meta } };
  main.innerHTML = `<div class="editor-wrap">
    <div class="editor-bar">
      <input class="ed-icon" id="ed-icon" value="${esc(p.meta.icon)}" title="아이콘 (이모지)">
      <input class="ed-title" id="ed-title" value="${esc(p.meta.title)}" title="제목">
      <span class="spacer"></span>
      <span class="status" id="ed-status"></span>
      <button class="btn" id="ed-cancel">취소</button>
      <button class="btn" id="ed-save" title="Ctrl+S">저장</button>
      <button class="btn primary" id="ed-done">저장하고 닫기</button>
    </div>
    <div class="tool-row">
      <button class="btn" data-ins="section" title="새 섹션 (빨간 제목)"># 섹션</button>
      <button class="btn" data-ins="sub" title="소제목">### 소제목</button>
      <button class="btn" data-ins="bold" title="굵게 (Ctrl+B)"><b>B</b></button>
      <button class="btn" data-ins="code" title="인라인 코드 (Ctrl+E)">\`코드\`</button>
      <button class="btn" data-ins="block" title="코드 블록">코드 블록</button>
      <button class="btn" data-ins="todo" title="미작성 표시">✏️ 미작성 블록</button>
      <button class="btn" data-ins="note" title="강조 상자">💡 메모 상자</button>
      <button class="btn" data-ins="table" title="표 편집기 (커서가 표 안에 있으면 그 표를 고친다)">▦ 표</button>
      <span class="help-wrap">
        <button class="btn help-btn" id="ed-help" title="도움말" aria-label="도움말">?</button>
        <div class="help-pop" id="ed-help-pop" hidden>이미지는 복사한 뒤 Ctrl+V 로 붙여넣기</div>
      </span>
    </div>
    <div class="editor-panes">
      <textarea id="ed-text" spellcheck="false"></textarea>
      <div class="preview" id="ed-preview"></div>
    </div></div>`;
  const ta = $('#ed-text');
  ta.value = p.body.replace(/^\n+/, '');
  const markDirty = () => { S.editing.dirty = true; $('#ed-status').textContent = '저장 안 됨'; schedulePreview(); };
  ta.addEventListener('input', markDirty);
  $('#ed-icon').addEventListener('input', markDirty);
  $('#ed-title').addEventListener('input', markDirty);
  $('#ed-save').addEventListener('click', () => saveEditor(false));
  $('#ed-done').addEventListener('click', () => saveEditor(true));
  $('#ed-cancel').addEventListener('click', () => {
    if (S.editing.dirty && !confirm('저장하지 않은 내용을 버릴까요?')) return;
    S.editing.dirty = false;
    location.hash = pageHref(slug);
  });
  // (?) 버튼: 누르면 도움말을 보이고, 다른 곳을 누르면 닫는다
  const helpPop = $('#ed-help-pop');
  $('#ed-help').addEventListener('click', (e) => { e.stopPropagation(); helpPop.hidden = !helpPop.hidden; });
  document.addEventListener('click', function close(e) {
    if (!helpPop.isConnected) { document.removeEventListener('click', close); return; }
    if (!e.target.closest('.help-wrap')) helpPop.hidden = true;
  });
  document.querySelectorAll('.tool-row [data-ins]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.ins === 'table') { openTableEditor(ta, markDirty); return; }
    insertSnippet(ta, b.dataset.ins); markDirty(); ta.focus();
  }));
  ta.addEventListener('keydown', (e) => editorKeys(e, ta, markDirty));
  ta.addEventListener('paste', (e) => {
    const plain = plainPaste;
    plainPaste = false;
    if (!plain && pasteTable(e, ta, markDirty)) return;
    pasteImage(e, ta, slug, markDirty);
  });
  renderPreview();
  ta.focus();
  ta.setSelectionRange(0, 0);
  ta.scrollTop = 0;
}

let previewTimer;
function schedulePreview() { clearTimeout(previewTimer); previewTimer = setTimeout(renderPreview, 150); }
function renderPreview() {
  const box = $('#ed-preview');
  const ta = $('#ed-text');
  if (!box || !ta || !S.editing) return;
  const fake = parsePage(S.editing.slug, buildRaw({ ...S.editing.meta, title: $('#ed-title').value, icon: $('#ed-icon').value }, ta.value));
  const scroll = box.scrollTop;
  box.innerHTML = `<div class="page-head"><span class="page-icon">${esc(fake.meta.icon || '📄')}</span><h1>${esc(fake.meta.title)}</h1></div>`;
  box.appendChild(renderPageBody(fake, { links: true }));
  box.scrollTop = scroll;
}

async function saveEditor(close) {
  const ed = S.editing;
  if (!ed) return;
  const meta = { ...ed.meta, title: $('#ed-title').value.trim() || ed.meta.title, icon: $('#ed-icon').value.trim() };
  const raw = buildRaw(meta, $('#ed-text').value);
  $('#ed-status').textContent = '저장 중…';
  const res = await fetch('/api/page/' + encodeURIComponent(ed.slug), {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: raw }),
  });
  if (!res.ok) { $('#ed-status').textContent = '저장 실패'; alert('저장하지 못했어요: ' + ((await res.json()).error || res.status)); return; }
  ed.dirty = false;
  ed.meta = meta;
  S.pages[ed.slug] = parsePage(ed.slug, raw);
  rebuildIndexes();
  $('#ed-status').textContent = '저장됨 ' + new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  toast('저장했어요');
  if (close) location.hash = pageHref(ed.slug);
}

function insertSnippet(ta, kind) {
  const { selectionStart: s, selectionEnd: e, value } = ta;
  const sel = value.slice(s, e);
  const lineStart = value.lastIndexOf('\n', s - 1) + 1;
  const atLineStart = s === lineStart;
  const nl = atLineStart ? '' : '\n';
  const snippets = {
    section: [`${nl}\n# `, sel || '새 섹션', '\n\n'],
    sub: [`${nl}\n### `, sel || '소제목', '\n\n'],
    bold: ['**', sel || '굵게', '**'],
    code: ['`', sel || '코드', '`'],
    block: [`${nl}\`\`\`cs\n`, sel || '// 코드', '\n```\n'],
    todo: [`${nl}:::todo `, '출처 (예: 3D 정리과제 12일차)', '\n- 채울 내용\n:::\n'],
    note: [`${nl}:::note 💡\n`, sel || '메모', '\n:::\n'],
    table: [`${nl}| 항목 | 설명 |\n| --- | --- |\n| `, sel || '내용', ' |  |\n'],
  };
  const [a, mid, b] = snippets[kind];
  ta.setRangeText(a + mid + b, s, e, 'end');
  ta.setSelectionRange(s + a.length, s + a.length + mid.length);
}

function editorKeys(e, ta, markDirty) {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.shiftKey && e.key.toLowerCase() === 'v') { plainPaste = true; return; }
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveEditor(false); return; }
  if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); insertSnippet(ta, 'bold'); markDirty(); return; }
  if (mod && e.key.toLowerCase() === 'e') { e.preventDefault(); insertSnippet(ta, 'code'); markDirty(); return; }
  const { selectionStart: s, selectionEnd: end, value } = ta;
  if (e.key === 'Tab') {
    e.preventDefault();
    const ls = value.lastIndexOf('\n', s - 1) + 1;
    const block = value.slice(ls, end);
    const lines = block.split('\n');
    const changed = e.shiftKey ? lines.map((l) => l.replace(/^ {1,2}/, '')) : lines.map((l) => '  ' + l);
    if (s === end && !e.shiftKey) { ta.setRangeText('  ', s, s, 'end'); }
    else {
      const text = changed.join('\n');
      ta.setRangeText(text, ls, end, 'preserve');
      ta.setSelectionRange(ls, ls + text.length);
    }
    markDirty();
    return;
  }
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && s === end) {
    const ls = value.lastIndexOf('\n', s - 1) + 1;
    const line = value.slice(ls, s);
    const m = line.match(/^(\s*)([-*+]|(\d+)\.)\s+(.*)$/);
    if (m) {
      e.preventDefault();
      if (!m[4].trim()) { ta.setRangeText('', ls, s, 'end'); ta.setRangeText('\n', ta.selectionStart, ta.selectionStart, 'end'); }
      else {
        const bullet = m[3] ? `${Number(m[3]) + 1}.` : m[2];
        ta.setRangeText(`\n${m[1]}${bullet} `, s, s, 'end');
      }
      markDirty();
    }
  }
}

async function pasteImage(e, ta, slug, markDirty) {
  const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
  if (!item) return;
  e.preventDefault();
  const file = item.getAsFile();
  const ext = (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  const st = $('#ed-status') || $('#save-status');
  if (st) st.textContent = '이미지 올리는 중…';
  const res = await fetch(`/api/image?page=${encodeURIComponent(slug)}&ext=${ext}`, { method: 'POST', body: file });
  const data = await res.json();
  if (!res.ok) { alert('이미지를 저장하지 못했어요'); return; }
  if (st) st.textContent = '';
  const s = ta.selectionStart;
  ta.setRangeText(`![](${data.path})`, s, ta.selectionEnd, 'end');
  markDirty();
}

/* ---------- 표: 붙여넣기 변환과 격자 편집기 ---------- */
let plainPaste = false; // Ctrl+Shift+V 는 표로 바꾸지 않고 글자 그대로 붙여넣는다

// 되돌리기(Ctrl+Z)가 되도록 브라우저 입력으로 글자를 바꾼다
function replaceText(ta, text, s, e) {
  ta.focus();
  ta.setSelectionRange(s, e);
  if (!document.execCommand('insertText', false, text)) ta.setRangeText(text, s, e, 'end');
}

// 표 앞뒤에 빈 줄이 하나씩 오도록 맞춘다
function padBlock(value, s, e, text) {
  const before = value.slice(0, s);
  const after = value.slice(e);
  const pre = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const post = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : after ? '\n\n' : '\n';
  return pre + text + post;
}

// CSV(쉼표)·TSV(탭) 글자를 행·열로 나눈다. 따옴표로 감싼 칸 안의 쉼표·줄바꿈·"" 를 처리한다
function parseDelimited(text, sep) {
  const rows = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) { rows[rows.length - 1].push(cell); cell = ''; }
    else if (c === '\n') { rows[rows.length - 1].push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  rows[rows.length - 1].push(cell);
  while (rows.length && rows[rows.length - 1].every((x) => !x.trim())) rows.pop();
  return rows;
}

// HTML 표의 칸 하나를 마크다운 글자로 (코드·굵게·줄바꿈 유지)
function cellToMd(td) {
  const walk = (n) => {
    if (n.nodeType === 3) return n.nodeValue.replace(/\s+/g, ' ');
    if (n.nodeType !== 1) return '';
    const tag = n.tagName;
    if (tag === 'BR') return '\n';
    if (tag === 'CODE') return n.textContent ? '`' + n.textContent + '`' : '';
    let inner = [...n.childNodes].map(walk).join('');
    if ((tag === 'B' || tag === 'STRONG') && inner.trim()) inner = `**${inner.trim()}**`;
    if (/^(P|DIV|LI|UL|OL)$/.test(tag)) inner = '\n' + inner + '\n';
    return inner;
  };
  return [...td.childNodes].map(walk).join('').replace(/ *\n */g, '\n').replace(/\n+/g, '\n').trim();
}

// 클립보드에 표가 있으면 행·열 배열을, 없으면 null 을 돌려준다
// loose: 한 줄짜리 탭 구분 글자도 표로 본다 (격자 편집기 칸에 붙여넣을 때)
function clipboardTable(dt, loose = false) {
  if (!dt) return null;
  const html = dt.getData('text/html');
  if (/<table/i.test(html)) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const table = doc.querySelector('table');
    const rest = doc.body.cloneNode(true);
    rest.querySelectorAll('table').forEach((t) => t.remove());
    // 표 말고 다른 글도 함께 복사했으면 표로 바꾸지 않는다
    if (table && !rest.textContent.trim()) {
      const rows = [...table.rows].map((tr) => [...tr.cells].map(cellToMd)).filter((r) => r.length);
      if (rows.length && (rows.length > 1 || rows[0].length > 1)) return rows;
    }
  }
  const text = dt.getData('text/plain').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  const first = text.split('\n')[0];
  if (/^\s*\|/.test(first)) return null; // 이미 마크다운 표
  for (const sep of ['\t', ',']) {
    if (!first.includes(sep)) continue;
    if (sep === ',' && /[;{]\s*$/m.test(text)) continue; // 코드 줄은 CSV 로 보지 않는다
    const rows = parseDelimited(text, sep);
    const n = rows[0]?.length || 0;
    const minRows = loose && sep === '\t' ? 1 : 2;
    if (rows.length >= minRows && n >= 2 && rows.every((r) => r.length === n)) return rows;
  }
  return null;
}

const mdCell = (s) => String(s ?? '').trim().replace(/\n/g, '<br>').replace(/\\?\|/g, '\\|');

function toMdTable(rows, header = true, aligns = [], indent = '') {
  const n = Math.max(1, ...rows.map((r) => r.length));
  const fix = (r) => Array.from({ length: n }, (_, i) => mdCell(r[i]));
  const line = (cells) => indent + '| ' + cells.join(' | ') + ' |';
  const head = header ? fix(rows[0] || []) : Array(n).fill('');
  const body = (header ? rows.slice(1) : rows).map(fix);
  const sep = Array.from({ length: n }, (_, i) => aligns[i] || '---');
  return [line(head), line(sep), ...body.map(line)].join('\n');
}

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  return s.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, '\n'));
}

// 커서가 있는 마크다운 표를 찾는다
function tableAt(value, pos) {
  const lines = value.split('\n');
  const idx = value.slice(0, pos).split('\n').length - 1;
  const isRow = (l) => /^\s*\|/.test(l || '');
  if (!isRow(lines[idx])) return null;
  let a = idx;
  let b = idx;
  while (a > 0 && isRow(lines[a - 1])) a--;
  while (b < lines.length - 1 && isRow(lines[b + 1])) b++;
  const block = lines.slice(a, b + 1);
  const start = lines.slice(0, a).reduce((n, l) => n + l.length + 1, 0);
  const hasSep = block.length >= 2 && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(block[1]);
  // 구분 줄(| --- |)이 빠진 표는 첫 줄을 제목 줄로 보고, 적용할 때 구분 줄을 넣는다
  const aligns = hasSep ? splitRow(block[1]).map((c) => (c.startsWith(':') ? ':' : '') + '---' + (c.endsWith(':') ? ':' : '')) : [];
  let rows = (hasSep ? [block[0], ...block.slice(2)] : block).map(splitRow);
  const header = rows[0].some((c) => c);
  if (!header) rows = rows.slice(1);
  return { start, end: start + block.join('\n').length, rows, header, aligns, indent: block[0].match(/^\s*/)[0] };
}

function pasteTable(e, ta, markDirty) {
  const rows = clipboardTable(e.clipboardData);
  if (!rows) return false;
  e.preventDefault();
  const s = ta.selectionStart;
  const raw = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
  // 원래 글자를 먼저 넣고 그것을 표로 바꾼다. Ctrl+Z 한 번이면 원래 글자로 돌아간다
  let end = ta.selectionEnd;
  if (raw) { replaceText(ta, raw, s, end); end = s + raw.length; }
  replaceText(ta, padBlock(ta.value, s, end, toMdTable(rows)), s, end);
  markDirty();
  toast('표로 바꿔 붙여넣었어요 · Ctrl+Z 를 누르면 원래 글자로');
  return true;
}

// 글자 폭 (한글·한자 등은 2칸)
const textWidth = (s) => Math.max(0, ...String(s).split('\n').map((l) => [...l].reduce((n, ch) => n + (/[ᄀ-ᇿ⺀-鿿가-힣豈-﫿＀-￯]/.test(ch) ? 2 : 1), 0)));

function openTableEditor(ta, markDirty) {
  const found = tableAt(ta.value, ta.selectionStart);
  let rows = found && found.rows.length ? found.rows.map((r) => [...r]) : [['', '', ''], ['', '', ''], ['', '', '']];
  const aligns = found ? [...found.aligns] : [];
  let cur = { r: 0, c: 0 };
  const width = () => Math.max(1, ...rows.map((r) => r.length));
  const normalize = () => { const n = width(); rows = rows.map((r) => Array.from({ length: n }, (_, i) => r[i] ?? '')); };
  normalize();

  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<div class="modal table-editor" role="dialog" aria-label="표 편집">
    <div class="te-bar">
      <b>${found ? '표 고치기' : '새 표'}</b>
      <button class="btn" data-a="row-add" title="지금 줄 아래에 줄 추가">+ 줄</button>
      <button class="btn" data-a="col-add" title="지금 칸 오른쪽에 칸 추가">+ 칸</button>
      <button class="btn" data-a="row-del" title="지금 줄 지우기">− 줄</button>
      <button class="btn" data-a="col-del" title="지금 칸(열) 지우기">− 칸</button>
      <button class="btn" data-a="row-up" title="지금 줄을 위로 (Alt+↑)">↑</button>
      <button class="btn" data-a="row-down" title="지금 줄을 아래로 (Alt+↓)">↓</button>
      <label><input type="checkbox" id="te-header"> 첫 줄은 제목 줄</label>
      <span class="spacer"></span>
      <button class="btn" data-a="cancel">취소</button>
      <button class="btn primary" data-a="ok">적용 (Ctrl+Enter)</button>
    </div>
    <div class="te-help">Tab 다음 칸 · Enter 아래 칸 · Shift+Enter 칸 안에서 줄바꿈 · 제미나이·엑셀 표를 칸에 붙여넣으면 그 자리부터 채워져요</div>
    <div class="te-scroll"><table class="te-grid"></table></div>
  </div>`;
  document.body.appendChild(back);
  const grid = back.querySelector('.te-grid');
  const headBox = back.querySelector('#te-header');
  headBox.checked = found ? found.header : true;

  const sync = () => grid.querySelectorAll('textarea').forEach((t) => { rows[+t.dataset.r][+t.dataset.c] = t.value; });
  const fit = (t) => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };
  const draw = () => {
    normalize();
    const n = width();
    const cols = Array.from({ length: n }, (_, c) => Math.min(380, Math.max(90, Math.max(...rows.map((r) => textWidth(r[c]))) * 7.6 + 22)));
    grid.innerHTML = `<colgroup>${cols.map((w) => `<col style="width:${w}px">`).join('')}</colgroup>` + rows.map((r, ri) =>
      `<tr class="${ri === 0 && headBox.checked ? 'te-head' : ''}">${r.map((v, ci) => `<td><textarea rows="1" data-r="${ri}" data-c="${ci}">${esc(v)}</textarea></td>`).join('')}</tr>`).join('');
    grid.querySelectorAll('textarea').forEach(fit);
    focusCell();
  };
  const focusCell = () => {
    cur.r = Math.max(0, Math.min(cur.r, rows.length - 1));
    cur.c = Math.max(0, Math.min(cur.c, width() - 1));
    const t = grid.querySelector(`textarea[data-r="${cur.r}"][data-c="${cur.c}"]`);
    if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); }
  };
  const act = (a) => {
    sync();
    const n = width();
    if (a === 'row-add') { rows.splice(cur.r + 1, 0, Array(n).fill('')); cur.r++; }
    if (a === 'col-add') { rows.forEach((r) => r.splice(cur.c + 1, 0, '')); aligns.splice(cur.c + 1, 0, '---'); cur.c++; }
    if (a === 'row-del' && rows.length > 1) rows.splice(cur.r, 1);
    if (a === 'col-del' && n > 1) { rows.forEach((r) => r.splice(cur.c, 1)); aligns.splice(cur.c, 1); }
    if (a === 'row-up' && cur.r > 0) { [rows[cur.r - 1], rows[cur.r]] = [rows[cur.r], rows[cur.r - 1]]; cur.r--; }
    if (a === 'row-down' && cur.r < rows.length - 1) { [rows[cur.r + 1], rows[cur.r]] = [rows[cur.r], rows[cur.r + 1]]; cur.r++; }
    if (a === 'cancel') return close();
    if (a === 'ok') return apply();
    draw();
  };
  const here = (t) => { if (t && t.dataset && t.dataset.r !== undefined) cur = { r: +t.dataset.r, c: +t.dataset.c }; };
  const close = () => { back.remove(); ta.focus(); };
  const apply = () => {
    sync();
    // 끝에 남은 빈 줄은 버린다
    while (rows.length > (headBox.checked ? 2 : 1) && rows[rows.length - 1].every((v) => !v.trim())) rows.pop();
    const md = toMdTable(rows, headBox.checked, aligns, found ? found.indent : '');
    back.remove();
    if (found) replaceText(ta, md, found.start, found.end);
    else replaceText(ta, padBlock(ta.value, ta.selectionStart, ta.selectionEnd, md), ta.selectionStart, ta.selectionEnd);
    markDirty();
  };

  back.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => act(b.dataset.a)));
  headBox.addEventListener('change', () => { sync(); draw(); });
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  grid.addEventListener('focusin', (e) => here(e.target));
  grid.addEventListener('input', (e) => fit(e.target));
  grid.addEventListener('paste', (e) => {
    const data = clipboardTable(e.clipboardData, true);
    if (!data) return;
    e.preventDefault();
    here(e.target);
    sync();
    data.forEach((r, i) => {
      while (rows.length <= cur.r + i) rows.push([]);
      r.forEach((v, j) => { rows[cur.r + i][cur.c + j] = v; });
    });
    draw();
  });
  back.addEventListener('keydown', (e) => {
    const t = e.target;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); apply(); return; }
    if (!t.dataset || t.dataset.r === undefined) return;
    here(t);
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); act(e.key === 'ArrowUp' ? 'row-up' : 'row-down'); return; }
    if (e.key === 'Tab') {
      e.preventDefault();
      const n = width();
      let i = cur.r * n + cur.c + (e.shiftKey ? -1 : 1);
      if (i < 0) return;
      if (i >= rows.length * n) { sync(); rows.push(Array(n).fill('')); draw(); }
      cur = { r: Math.floor(i / n), c: i % n };
      focusCell();
    } else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (cur.r === rows.length - 1) { sync(); rows.push(Array(width()).fill('')); cur.r++; draw(); }
      else { cur.r++; focusCell(); }
    }
  });
  draw();
}

/* =========================================================
   공통
   ========================================================= */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 1600);
}

function bindImageViewer() {
  document.addEventListener('click', (e) => {
    const img = e.target.closest('.md img');
    if (!img) return;
    e.preventDefault();
    openImageViewer(img);
  });
}

function openImageViewer(img) {
  const prev = $('.img-viewer');
  if (prev) prev.remove();
  const wrap = document.createElement('div');
  wrap.className = 'img-viewer';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'img-viewer-back';
  back.setAttribute('aria-label', '닫기');
  back.textContent = '←';
  const viewImg = document.createElement('img');
  viewImg.src = img.currentSrc || img.src;
  viewImg.alt = img.alt || '';
  wrap.append(back, viewImg);
  if (img.alt) {
    const cap = document.createElement('div');
    cap.className = 'img-viewer-cap';
    cap.textContent = img.alt;
    wrap.append(cap);
  }
  const close = () => {
    document.removeEventListener('keydown', onKey);
    wrap.remove();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  };
  back.addEventListener('click', close);
  wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  document.addEventListener('keydown', onKey);
  document.body.append(wrap);
  back.focus();
}

function bindGlobal() {
  const input = $('#search-input');
  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const q = input.value;
      const { parts } = parseHash();
      if (parts[0] === 'search' && $('#sq')) { $('#sq').value = q; $('#sq').dispatchEvent(new Event('input')); }
      else if (q.trim()) location.hash = '#/search?q=' + encodeURIComponent(q);
    }, 150);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') location.hash = '#/search?q=' + encodeURIComponent(input.value);
    if (e.key === 'ArrowDown' && $('#sq')) { e.preventDefault(); $('#sq').focus(); moveSelection(e); }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !document.body.classList.contains('editing')) {
      e.preventDefault();
      const target = $('#sq') || input;
      target.focus();
      target.select();
    }
    if (e.key === 'e' && !STATIC && !e.ctrlKey && !e.metaKey && !e.altKey && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
      const { parts } = parseHash();
      if (parts[0] === 'p' && parts[1]) { e.preventDefault(); location.hash = '#/edit/' + encodeURIComponent(parts[1]); }
    }
  });
  window.addEventListener('beforeunload', (e) => {
    if (S.editing && S.editing.dirty) { e.preventDefault(); e.returnValue = ''; }
    if (S.blk && S.blk.ta.value.replace(/\s+$/, '') !== S.blk.orig.replace(/\s+$/, '')) { e.preventDefault(); e.returnValue = ''; }
  });
  window.addEventListener('hashchange', route);

  // 파일이 밖에서 바뀌면 다시 불러온다 (로컬 앱에서만)
  if (STATIC) {
    bindImageViewer();
    return;
  }
  const ev = new EventSource('/api/events');
  ev.onmessage = async () => {
    if (S.editing || S.blk) { toast('파일이 밖에서 바뀌었어요. 편집을 마친 뒤 새로고침하세요.'); return; }
    const scroll = $('#main').scrollTop;
    await loadData();
    lastRoute = '';
    await route();
    $('#main').scrollTop = scroll;
    toast('바뀐 내용을 다시 불러왔어요');
  };
}

(async function init() {
  bindGlobal();
  await loadData();
  route();
})();
