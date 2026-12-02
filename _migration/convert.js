// 노션에서 받은 원본(raw/*.txt)을 wiki/pages/*.md 로 바꾸는 일회용 변환기
// 사용: node _migration/convert.js
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const RAW = path.join(__dirname, 'raw');
const OUT = path.join(ROOT, 'wiki', 'pages');
const TOC_OUT = path.join(ROOT, 'wiki', 'toc.json');
const LINKS_OUT = path.join(ROOT, 'wiki', 'links.json');
const pagesDef = JSON.parse(fs.readFileSync(path.join(__dirname, 'pages.json'), 'utf8'));
const extra = fs.existsSync(path.join(__dirname, 'extra-links.json'))
  ? JSON.parse(fs.readFileSync(path.join(__dirname, 'extra-links.json'), 'utf8'))
  : {};

const toSlug = (t) => t.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();

// 노션 ID -> 위키 슬러그
const idToSlug = {};
const toc = [];
for (const c of pagesDef) {
  const cat = { category: c.category, groups: [] };
  for (const g of c.groups) {
    const grp = { name: g.name, pages: [] };
    for (const [title, id] of g.pages) {
      const slug = toSlug(title);
      idToSlug[id] = slug;
      grp.pages.push(slug);
    }
    cat.groups.push(grp);
  }
  toc.push(cat);
}

const report = { leftovers: {}, notes: [] };

function wikiLink(id, text) {
  const slug = idToSlug[id];
  if (slug) return text && text !== slug ? `[[${slug}|${text}]]` : `[[${slug}]]`;
  const ex = extra[id];
  if (ex && ex.slug) return text && text !== ex.slug ? `[[${ex.slug}|${text}]]` : `[[${ex.slug}]]`;
  const label = text || (ex && ex.title) || '노션 문서';
  return `[${label}](https://app.notion.com/p/${id})`;
}

// 굵게: CommonMark 규칙상 ** 가 안전하게 닫히는 경우에만 ** 를 쓰고, 아니면 <b> 를 그대로 둔다
const isWs = (c) => !c || /\s/.test(c);
const isPunct = (c) => !!c && /[!-/:-@[-`{-~ -⁯　-〿＀-･"'“”‘’]/.test(c);
function convertBold(line) {
  return line.replace(/<b>([\s\S]*?)<\/b>/g, (m, inner, off, str) => {
    if (!inner.trim()) return inner;
    if (inner !== inner.trim() || inner.includes('*')) return m;
    const before = str[off - 1];
    const after = str[off + m.length];
    const first = inner[0];
    const last = inner[inner.length - 1];
    const openOk = !isWs(first) && (!isPunct(first) || isWs(before) || isPunct(before));
    const closeOk = !isWs(last) && (!isPunct(last) || isWs(after) || isPunct(after));
    return openOk && closeOk ? `**${inner}**` : m;
  });
}

function convertInline(line) {
  let s = line;
  // 노션 페이지 링크(멘션)
  s = s.replace(/<mention url="https:\/\/app\.notion\.com\/p\/([0-9a-f]{32})[^"]*"\s*\/>/g, (m, id) => wikiLink(id, ''));
  s = s.replace(/<mention url="https:\/\/app\.notion\.com\/p\/([0-9a-f]{32})[^"]*">([\s\S]*?)<\/mention>/g, (m, id, t) => wikiLink(id, t.trim()));
  s = s.replace(/<mention url="([^"]*)">([\s\S]*?)<\/mention>/g, (m, u, t) => `[${t.trim() || u}](${u})`);
  // 마크다운 링크 중 노션 페이지를 가리키는 것
  s = s.replace(/\[([^\]]*)\]\(https:\/\/app\.notion\.com\/p\/([0-9a-f]{32})(#[0-9a-f]+)?\)/g, (m, t, id) => {
    const ex = extra[id];
    if (ex && ex.anchors && ex.anchors[t]) return ex.anchors[t];
    return wikiLink(id, t);
  });
  s = s.replace(/<span color="[^"]*">([\s\S]*?)<\/span>/g, '$1');
  s = s.replace(/<code>([\s\S]*?)<\/code>/g, (m, c) => (c.includes('`') ? '`` ' + c + ' ``' : '`' + c + '`'));
  s = convertBold(s);
  s = s.replace(/<br\s*\/?>/g, '<br>');
  // 노션식 이스케이프 중 마크다운에서 필요 없는 것만 푼다
  s = s.replace(/\\([{}~^])/g, '$1');
  return s;
}

function convertTable(block) {
  const header = /<table[^>]*header-row="true"/.test(block);
  const rows = [];
  for (const tr of block.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const cells = [];
    for (const td of tr[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)) {
      let c = td[1]
        .replace(/<ul>\s*/g, '')
        .replace(/\s*<\/ul>/g, '')
        .replace(/<li>\s*([\s\S]*?)\s*<\/li>/g, '• $1\n')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map(convertInline)
        .join('<br>');
      c = c.replace(/(<br>\s*)+$/, '').replace(/(?<!\\)\|/g, '\\|');
      cells.push(c || ' ');
    }
    rows.push(cells);
  }
  if (!rows.length) return '';
  const n = Math.max(...rows.map((r) => r.length));
  const line = (r) => '| ' + Array.from({ length: n }, (_, i) => r[i] || ' ').join(' | ') + ' |';
  const out = [];
  if (header) out.push(line(rows.shift()));
  else out.push(line([]));
  out.push('| ' + Array(n).fill('---').join(' | ') + ' |');
  for (const r of rows) out.push(line(r));
  return out.join('\n');
}

function convertPage(id, rawText) {
  const [head, ...rest] = rawText.replace(/\r\n/g, '\n').split(/\n---\n/);
  const meta = {};
  for (const l of head.split('\n')) {
    const m = l.match(/^(\w+):\s?(.*)$/);
    if (m) meta[m[1]] = m[2].trim();
  }
  const lines = rest.join('\n---\n').split('\n');
  const out = [];
  const stack = [];
  let fence = false;
  let source = '';
  const images = {};
  const tsv = path.join(RAW, id + '.images.tsv');
  if (fs.existsSync(tsv)) {
    for (const l of fs.readFileSync(tsv, 'utf8').split('\n')) {
      const [ref, file] = l.split('\t');
      if (ref && file) images[ref.trim()] = file.trim();
    }
  }
  const imgPath = (ref) => {
    const f = images[ref] || images[ref.replace(/&amp;/g, '&')];
    if (!f) report.notes.push(`${meta.title}: 이미지 파일을 찾지 못함`);
    return f ? `../images/${f}` : ref;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; out.push(line); continue; }
    if (fence) { out.push(line); continue; }

    // 제목
    let m = t.match(/^<h([1-6])[^>]*>(.*)<\/h\1>$/);
    if (m) { out.push('', '#'.repeat(+m[1]) + ' ' + convertInline(m[2].trim()), ''); continue; }
    m = t.match(/^<h([1-6])[^>]*>$/);
    if (m) {
      const buf = [];
      while (++i < lines.length && !lines[i].trim().startsWith(`</h${m[1]}>`)) buf.push(lines[i].trim());
      out.push('', '#'.repeat(+m[1]) + ' ' + convertInline(buf.join(' ').trim()), '');
      continue;
    }

    // 콜아웃
    m = t.match(/^<callout([^>]*)>$/);
    if (m) {
      const attrs = m[1];
      const icon = (attrs.match(/icon="([^"]*)"/) || [])[1] || '';
      const color = (attrs.match(/color="([^"]*)"/) || [])[1] || '';
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      const first = (lines[j] || '').trim();
      if (first.startsWith('아직 작성되지 않은 항목')) {
        const src = (first.match(/\(출처:\s*([^)]*)\)/) || [])[1] || '';
        out.push('', `:::todo ${src}`.trim());
        stack.push('todo');
        i = j;
      } else if (!icon && /gray/.test(color)) {
        stack.push('plain');
      } else {
        out.push('', `:::note ${icon || '💡'}`);
        stack.push('note');
      }
      continue;
    }
    if (t === '</callout>') {
      const k = stack.pop();
      if (k === 'todo' || k === 'note') out.push(':::', '');
      continue;
    }

    // 표
    if (/^<table[\s>]/.test(t)) {
      const buf = [line];
      while (++i < lines.length && !lines[i].trim().startsWith('</table>')) buf.push(lines[i]);
      out.push('', convertTable(buf.join('\n')), '');
      continue;
    }
    if (/^<\/?columns>$|^<column[^>]*>$|^<\/column>$/.test(t)) { out.push(''); continue; }
    if (t === '<p />' || t === '<p></p>') { out.push(''); continue; }

    // 이미지
    m = t.match(/^<image source="([^"]*)"\s*\/>$/);
    if (m) { out.push(`![](${imgPath(m[1])})`); continue; }
    m = t.match(/^<image source="([^"]*)">(.*?)(<\/image>)?$/);
    if (m) {
      let cap = m[2];
      if (!m[3]) {
        const buf = [cap];
        while (++i < lines.length && lines[i].trim() !== '</image>') buf.push(lines[i].trim());
        cap = buf.join(' ');
      }
      cap = cap.replace(/[[\]]/g, '').trim();
      out.push(`![${cap}](${imgPath(m[1])})`);
      continue;
    }

    // 맨 아래 "원본:" 줄
    if (t.includes('원본: </span>')) {
      source = convertInline(t.replace(/^.*?원본: <\/span>/, '')).trim();
      while (out.length && (!out[out.length - 1].trim() || out[out.length - 1].trim() === '---')) out.pop();
      continue;
    }

    // 표 밖의 목록 태그
    if (t === '<ul>' || t === '</ul>') continue;
    m = t.match(/^<li>(.*)<\/li>$/);
    if (m) { out.push('- ' + convertInline(m[1])); continue; }
    if (t === '<li>') {
      const buf = [];
      while (++i < lines.length && lines[i].trim() !== '</li>') buf.push(lines[i].trim());
      out.push('- ' + convertInline(buf.filter(Boolean).join(' ')));
      continue;
    }

    out.push(convertInline(line));
  }
  if (stack.some((k) => k !== 'plain')) report.notes.push(`${meta.title}: 닫히지 않은 콜아웃`);

  let body = out.join('\n').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  // 남은 HTML 태그 점검 (코드블록·인라인 코드 제외)
  const check = body.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  for (const tag of check.match(/<\/?[a-zA-Z][a-zA-Z0-9-]*/g) || []) {
    if (['<br', '<b', '</b'].includes(tag)) continue;
    (report.leftovers[tag] = report.leftovers[tag] || []).push(meta.title);
  }

  const fm = ['---', `title: ${meta.title}`, `icon: ${meta.icon || ''}`, `notion: ${id}`];
  if (source) fm.push(`source: ${source}`);
  fm.push('---', '');
  return { slug: toSlug(meta.title), text: fm.join('\n') + '\n' + body, title: meta.title };
}

// ---------- 실행 ----------
// 이미 위키에 페이지가 있으면, 직접 고친 내용을 덮어쓰지 않도록 멈춘다
if (fs.existsSync(OUT) && fs.readdirSync(OUT).some((f) => f.endsWith('.md')) && !process.argv.includes('--force')) {
  console.log('wiki/pages 에 이미 페이지가 있어서 멈췄습니다. 노션 원본으로 전부 덮어쓰려면 --force 를 붙이세요.');
  process.exit(1);
}
fs.mkdirSync(OUT, { recursive: true });
let count = 0;
for (const id of Object.keys(idToSlug)) {
  const file = path.join(RAW, id + '.txt');
  if (!fs.existsSync(file)) { report.notes.push(`원본 없음: ${id}`); continue; }
  const page = convertPage(id, fs.readFileSync(file, 'utf8'));
  if (page.slug !== idToSlug[id]) report.notes.push(`제목 불일치: 목차 "${idToSlug[id]}" / 페이지 "${page.slug}"`);
  fs.writeFileSync(path.join(OUT, idToSlug[id] + '.md'), page.text, 'utf8');
  count++;
}
fs.writeFileSync(TOC_OUT, JSON.stringify(toc, null, 2) + '\n', 'utf8');
if (!fs.existsSync(LINKS_OUT)) {
  fs.writeFileSync(LINKS_OUT, JSON.stringify({
    _설명: 'aliases: {"별칭": "원래 용어"} 로 쓰면 별칭도 자동 링크됩니다. exclude 에 넣은 용어는 자동 링크하지 않습니다.',
    aliases: { Queue: '큐', Stack: '스택', '연결 리스트': '연결리스트' },
    exclude: [],
  }, null, 2) + '\n', 'utf8');
}
console.log(`변환 ${count}개`);
console.log('남은 태그:', Object.fromEntries(Object.entries(report.leftovers).map(([k, v]) => [k, [...new Set(v)]])));
console.log('참고:', report.notes);
