/* 유찬위키 클라이언트 */
'use strict';

const md = window.markdownit({ html: true, linkify: true, breaks: true, typographer: false });

const S = {
  toc: [],
  links: { aliases: {}, exclude: [] },
  pages: {},        // slug -> page 객체
  order: [],        // 목차 순서의 slug 목록
  sectionIndex: [], // 검색용 섹션 목록
  terms: null,      // 자동 링크 사전
  editing: null,    // 편집 중 상태
};

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s).toLowerCase().replace(/\s+/g, '');
const HANGUL = '가-힣ㄱ-ㅎㅏ-ㅣ';

/* =========================================================
   페이지 파일 해석
   ========================================================= */
function parsePage(slug, raw) {
  const meta = { title: slug, icon: '', notion: '', source: '' };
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
  if (meta.notion) lines.push(`notion: ${meta.notion}`);
  if (meta.source) lines.push(`source: ${meta.source}`);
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
  for (const [slug, raw] of Object.entries(data.pages)) S.pages[slug] = parsePage(slug, raw);
  rebuildIndexes();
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
  renderToc();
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
      if (n.parentElement.closest('a, code, pre, h1, h2, h3, h4, summary, .todo-head')) return NodeFilter.FILTER_REJECT;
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
      const href = pageHref(slug, sec ? sectionId(sec) : null);
      return `[${label}](<${href}>)`;
    }));
  }
  while (stack.length) { const k = stack.pop(); out.push('', k === 'toggle' ? '</details>' : k === 'note' ? '</div></div>' : '</div>', ''); }
  return out.join('\n');
}

function renderMarkdown(text) {
  const div = document.createElement('div');
  div.className = 'md';
  div.innerHTML = md.render(preprocess(text));
  div.querySelectorAll('a[href^="http"]').forEach((a) => { a.target = '_blank'; a.rel = 'noopener'; });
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
  // 이미지 설명(alt)을 아래에 보여준다
  div.querySelectorAll('img[alt]').forEach((img) => {
    if (!img.alt.trim()) return;
    const cap = document.createElement('span');
    cap.className = 'img-cap';
    cap.textContent = img.alt;
    img.after(cap);
  });
  return div;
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
  if (S.editing && S.editing.dirty && location.hash !== S.editing.hash) {
    if (!confirm('저장하지 않은 내용이 있어요. 나갈까요?')) { history.replaceState(null, '', S.editing.hash); return; }
  }
  if (S.editing && location.hash !== S.editing.hash) S.editing = null;
  const { parts, q } = parseHash();
  const main = $('#main');
  hideTip();
  const prevRoute = lastRoute;
  lastRoute = parts[0] || '';
  if (parts[0] === 'p' && parts[1]) showPage(parts[1], parts[2], prevRoute === 'p');
  else if (parts[0] === 'edit' && parts[1] && STATIC) { location.replace(pageHref(parts[1])); return; }
  else if (parts[0] === 'edit' && parts[1]) showEditor(parts[1]);
  else if (parts[0] === 'search') showSearch(q.get('q') || '', q.get('cat') || '', q.get('t') === '1');
  else if (parts[0] === 'todo') showTodo(q.get('cat') || '');
  else showHome();
  markActive();
  if (parts[0] !== 'p' || !parts[2]) main.scrollTop = 0;
}

function markActive() {
  const { parts } = parseHash();
  document.querySelectorAll('.side-nav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === (parts[0] || 'home') || (a.dataset.nav === 'home' && !parts[0])));
  document.querySelectorAll('.toc-page').forEach((a) => {
    const on = (parts[0] === 'p' || parts[0] === 'edit') && a.dataset.slug === parts[1];
    a.classList.toggle('active', on);
    if (on) { const d = a.closest('details.toc-group'); if (d) { d.open = true; d.closest('details.toc-cat').open = true; } }
  });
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
  location.hash = '#/edit/' + encodeURIComponent(data.slug);
}

/* =========================================================
   홈
   ========================================================= */
function showHome() {
  const main = $('#main');
  const nSec = S.sectionIndex.filter((s) => s.sec.title).length;
  const todos = collectTodos();
  let html = `<div class="page-wrap"><div class="page-head"><span class="page-icon">📘</span><h1>유찬위키</h1></div>
    <div class="home-stats">
      <div class="stat"><b>${S.order.length}</b><span>페이지</span></div>
      <div class="stat"><b>${nSec}</b><span>섹션</span></div>
      <a class="stat" href="#/todo" style="color:inherit;text-decoration:none"><b>${todos.length}</b><span>미작성 항목</span></a>
    </div>`;
  for (const c of S.toc) {
    html += `<div class="home-cat"><h2>${esc(c.category)}</h2><div class="home-groups">`;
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
}

/* =========================================================
   페이지 보기
   ========================================================= */
function showPage(slug, sid, samePageView) {
  const main = $('#main');
  const p = S.pages[slug];
  if (!p) { main.innerHTML = `<div class="page-wrap"><p class="notfound">페이지를 찾을 수 없어요: ${esc(slug)}</p></div>`; return; }
  const current = main.querySelector('.page-wrap[data-slug]');
  if (!(samePageView && current && current.dataset.slug === slug)) {
    const wrap = document.createElement('div');
    wrap.className = 'page-wrap';
    wrap.dataset.slug = slug;
    wrap.innerHTML = `<div class="crumbs">${esc(p.category)} › ${esc(p.group)}</div>
      <div class="page-head"><span class="page-icon">${esc(p.meta.icon || '📄')}</span><h1>${esc(p.meta.title)}</h1>
      <div class="actions"><button class="btn" id="edit-btn" title="편집 (E)">✏️ 편집</button></div></div>`;
    const body = document.createElement('div');
    body.className = 'page-body';
    body.appendChild(renderPageBody(p));
    wrap.appendChild(body);
    if (p.meta.source && !STATIC) {
      const src = document.createElement('div');
      src.className = 'page-source md';
      src.innerHTML = '원본: ' + md.renderInline(p.meta.source);
      src.querySelectorAll('a').forEach((a) => { a.target = '_blank'; a.rel = 'noopener'; });
      wrap.appendChild(src);
    }
    main.innerHTML = '';
    main.appendChild(wrap);
    $('#edit-btn').addEventListener('click', () => { location.hash = '#/edit/' + encodeURIComponent(slug); });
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
      <button class="btn" data-ins="table" title="표">표</button>
      <span class="status" style="margin-left:auto;align-self:center">이미지는 복사한 뒤 Ctrl+V 로 붙여넣기</span>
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
  document.querySelectorAll('.tool-row [data-ins]').forEach((b) => b.addEventListener('click', () => { insertSnippet(ta, b.dataset.ins); markDirty(); ta.focus(); }));
  ta.addEventListener('keydown', (e) => editorKeys(e, ta, markDirty));
  ta.addEventListener('paste', (e) => pasteImage(e, ta, slug, markDirty));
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
  $('#ed-status').textContent = '이미지 올리는 중…';
  const res = await fetch(`/api/image?page=${encodeURIComponent(slug)}&ext=${ext}`, { method: 'POST', body: file });
  const data = await res.json();
  if (!res.ok) { alert('이미지를 저장하지 못했어요'); return; }
  const s = ta.selectionStart;
  ta.setRangeText(`![](${data.path})`, s, ta.selectionEnd, 'end');
  markDirty();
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
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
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
  });
  window.addEventListener('hashchange', route);

  // 파일이 밖에서 바뀌면 다시 불러온다 (로컬 앱에서만)
  if (STATIC) return;
  const ev = new EventSource('/api/events');
  ev.onmessage = async () => {
    if (S.editing) { toast('파일이 밖에서 바뀌었어요. 편집을 마친 뒤 새로고침하세요.'); return; }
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
