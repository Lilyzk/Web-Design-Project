/* =====================================================================
   AZCEND
   ===================================================================== */

/* ---------------------------------------------------------------------
   1. SETTINGS
   --------------------------------------------------------------------- */
const CONFIG = {
  MAPTILER_KEY: 'O23PDLswcoaK3ruYRya4',   // https://cloud.maptiler.com/account/keys/
  AI_KEY: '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',             // https://console.groq.com/
  AI_MODEL: 'openai/gpt-oss-120b',     // text model (meals, chat, invites...)
  // The text model above cannot see images. Timetable photos use
  // this vision-capable Groq model instead. Check https://console.groq.com/docs/vision
  // for the current model name if this one is ever retired.
  VISION_MODEL: 'qwen/qwen3.8-27b',  // vision model (timetables, scanned PDFs)
  // Free public OSRM servers: light, non-commercial use only (1 req/sec).
  ROUTE_BASE: 'https://routing.openstreetmap.de',
  VIDEO_URL: '../assets/Tutorial Web Nav.mp4',
  PRICE_MONTHLY: '$5.99',
  PRICE_YEARLY: '$58.00',
  CHECKOUT_URL: ''                   // Stripe Payment Link etc.
};

const hasKey = k => !!k && !k.startsWith('YOUR_') && !k.startsWith('I WILL');
const hasAI = () => hasKey(CONFIG.AI_KEY);
const hasMap = () => hasKey(CONFIG.MAPTILER_KEY);

/* ---------------------------------------------------------------------
   2. HELPERS
   --------------------------------------------------------------------- */
const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
const enc = encodeURIComponent;
const pad = n => String(n).padStart(2, '0');
const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = s => String(s).replace(/[&<>"]/g, c => ESC_MAP[c]);

const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayStart = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const shortDate = d => new Date(d + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const monIndex = d => (d.getDay() + 6) % 7; // Monday = 0

const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { } }
};

/* Segmented button group: seg('#id', [[key, label], ...], activeKey, 'handlerName') */
function seg(sel, items, active, fn) {
  $(sel).innerHTML = items
    .map(([k, l]) => `<button class="${k === active ? 'on' : ''}" onclick="${fn}('${k}')">${l}</button>`)
    .join('');
}

const unfence = t => t.replace(/```json|```/g, '').trim();

/* [FIX 2] Remove emojis and turn keycap emojis (1 + FE0F + 20E3) into "1." */
function stripEmoji(t) {
  return String(t)
    .replace(/(\d)\uFE0F?\u20E3/g, '$1.')                       // keycap digits -> "1."
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D\u20E3]/gu, '')
    .replace(/[ \t]{2,}/g, ' ')                                 // collapse doubled spaces left behind
    .replace(/^[ \t]+$/gm, '');                                 // blank lines that only had emoji
}

async function callAI(prompt, { system, history = [], model, image, temperature = 0.7 } = {}) {
  // With an image, the user message becomes a list of text + image parts.
  // image can be one data URL or an array of them (multi-page PDFs)
  const imgs = image ? [].concat(image) : [];
  const userMsg = prompt
    ? [{ role: 'user', content: imgs.length
        ? [{ type: 'text', text: prompt }, ...imgs.map(u => ({ type: 'image_url', image_url: { url: u } }))]
        : prompt }]
    : [];
  const messages = [
    ...(system ? [{ role: 'system', content: system }] : []),
    ...history,
    ...userMsg
  ];
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${CONFIG.AI_KEY}` },
    body: JSON.stringify({ model: model || CONFIG.AI_MODEL, messages, temperature })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || `Groq API error: ${res.status}`);
  return data.choices[0].message.content;
}

/* ---------------------------------------------------------------------
   3. GLOBAL STATE
   --------------------------------------------------------------------- */
const EV = [];   // calendar events
const R = [];    // review schedule
const C = {};    // pre-reading checklist
const H = [];    // habits
const GL = [];   // grocery list
const PL = [];   // saved places
const NE = [];   // networking events
const COM = [];  // communities
const CH = [];   // chat messages
let SS = [];     // study sessions
let uid = 0, nid = 0;   // uid = calendar event id counter (NOT the Firebase uid)
let user = null;
let authMode = 'up';
let profEditing = false;
let APP_READY = false;

/* ---------------------------------------------------------------------
   4. NAVIGATION
   --------------------------------------------------------------------- */
const TABS = [['home', 'Home'], ['transition', 'Transition'], ['self', 'Self reliance'], ['net', 'Networking'], ['map', 'Map']];

function renderTabs() {
  const n = unreadItems().length;
  const cur = document.body.dataset.page;
  const tabs = TABS.concat(n ? [['notifications', 'Notifications']] : []);
  $('#tabs').innerHTML = tabs.map(([id, label]) =>
    `<button data-t="${id}" class="${id === cur ? 'on' : ''}" onclick="go('${id}')">${label}${id === 'notifications' ? ` <span class="tbadge">${n}</span>` : ''}</button>`
  ).join('');
}

function go(id) {
  const prev = document.body.dataset.page;
  if (prev === 'notifications' && id !== 'notifications') markAllRead();
  document.body.dataset.page = id;
  if (id === 'map') { rGap(); initMap(); }
  $$('.page').forEach(p => p.classList.toggle('on', p.id === 'p-' + id));
  renderTabs();
  if (id === 'notifications') renderNotif();
  scrollTo({ top: 0, behavior: 'smooth' });
}

/* ---------------------------------------------------------------------
   5. ADVICE RAIL
   --------------------------------------------------------------------- */
const ADVICE = [
  ['Do your pre-readings and review notes weekly. High school habits won’t carry you through midterms.', 'Second-year'],
  ['Start midterm review a full week early. Cramming doesn’t work with university course loads.', 'Second-year'],
  ['Say hi at orientation and join a club in week one. Most of my friends came from there.', 'Second-year'],
  ['Residence is great, but nobody reminds you of deadlines. Build your own routine early.', 'Second-year'],
  ['Call home on a schedule. It makes the quiet first weeks feel lighter.', 'Second-year'],
  ['Go to office hours. Professors remember the students who show up.', 'First-year'],
  ['Don’t compare your first month to anyone else’s. Everyone is still figuring it out.', 'First-year'],
  ['Plan your meals on Sunday. It saves money and a lot of stress.', 'First-year']
];
const rail_ = $('#rail');
let adviceFilter = 'All';

function setAf(f) { adviceFilter = f; rAdv(); }
function rAdv() {
  rail_.innerHTML = ADVICE
    .filter(a => adviceFilter === 'All' || a[1] === adviceFilter)
    .map(a => `<div class="q"><span class="yr">${a[1].replace('-', ' ')}</span><p>“${a[0]}”</p></div>`)
    .join('');
  rail_.scrollLeft = 0;
  $('#afs').innerHTML = ['All', 'First-year', 'Second-year']
    .map(f => `<button class="${f === adviceFilter ? 'on' : ''}" onclick="setAf('${f}')">${f.replace('-', ' ')}</button>`)
    .join('');
}
function rail(d) { rail_.scrollBy({ left: d * 316, behavior: 'smooth' }); }

let dragging = false, dragX = 0, dragLeft = 0;
rail_.onpointerdown = e => { dragging = true; dragX = e.clientX; dragLeft = rail_.scrollLeft; rail_.classList.add('drag'); };
addEventListener('pointermove', e => { if (dragging) rail_.scrollLeft = dragLeft - (e.clientX - dragX); });
addEventListener('pointerup', () => { dragging = false; rail_.classList.remove('drag'); });

/* ---------------------------------------------------------------------
   6. CALENDAR
   --------------------------------------------------------------------- */
const DEFAULT_REM = { class: 15, assignment: 1440, deadline: 1440, goal: 30 };
const EVENT_TYPES = [['class', 'Class'], ['assignment', 'Assignment'], ['deadline', 'Exam'], ['goal', 'Goal']];

const remMins = e => (e.rem !== undefined ? e.rem : DEFAULT_REM[e.type]);
const byTime = (a, b) => (a.time || '').localeCompare(b.time || '');
const timeRange = e => (e.all || !e.time ? 'All day' : e.time + (e.end ? '–' + e.end : ''));

function remText(e) {
  const m = remMins(e);
  if (m == null) return 'No reminder';
  const d = new Date(e.date + 'T' + (e.all || !e.time ? '09:00' : e.time));
  d.setMinutes(d.getMinutes() - m);
  const hm = d.toTimeString().slice(0, 5);
  return 'Reminder ' + (fmt(d) === e.date ? hm : shortDate(fmt(d)) + ' ' + hm);
}

let viewMonth = new Date(); viewMonth.setDate(1);
let sel = fmt(new Date());
let editId = null, evType = 'class', remTouched = false;

function renderCal() {
  const y = viewMonth.getFullYear(), mo = viewMonth.getMonth(), today = fmt(new Date());
  const daysInMonth = new Date(y, mo + 1, 0).getDate();
  $('#mt').textContent = viewMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  let h = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => `<div class="wd">${d}</div>`).join('');
  h += '<div class="cell off"></div>'.repeat(viewMonth.getDay());

  for (let d = 1; d <= daysInMonth; d++) {
    const ds = fmt(new Date(y, mo, d));
    const es = EV.filter(e => e.date === ds).sort(byTime);
    h += `<div class="cell ${ds === today ? 'today' : ''} ${ds === sel ? 'sel' : ''}"
            ondragover="event.preventDefault();this.classList.add('dov')"
            ondragleave="this.classList.remove('dov')"
            ondrop="dp(event,'${ds}')"
            onclick="openEv(null,'${ds}')"><b>${d}</b>${
      es.slice(0, 2).map(e => `<span class="ev t-${e.type}" draggable="true" ondragstart="dg(event,${e.id})" onclick="event.stopPropagation();openEv(${e.id})">${esc(e.title)}</span>`).join('')
    }${es.length > 2 ? `<span class="more">+${es.length - 2} more</span>` : ''}</div>`;
  }
  const trailing = (viewMonth.getDay() + daysInMonth) % 7;
  if (trailing) h += '<div class="cell off"></div>'.repeat(7 - trailing);
  $('#cal').innerHTML = h;

  $('#dh').textContent = new Date(sel + 'T00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  const dayEvents = EV.filter(e => e.date === sel).sort(byTime);
  $('#dl').innerHTML = dayEvents.length
    ? dayEvents.map(e => `<li class="it"><span class="ev t-${e.type}" style="margin:0;cursor:pointer" onclick="openEv(${e.id})">${esc(e.title)}</span><small>${timeRange(e)}${e.loc ? ' · ' + esc(e.loc) : ''}<br>${remText(e)}</small><button class="chip" style="padding:2px 8px" onclick="del(${e.id})" aria-label="Delete">×</button></li>`).join('')
    : '<p class="muted">Nothing on this day.</p>';

  const upcoming = EV.filter(e => e.date >= today)
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))
    .slice(0, 5);
  $('#up').innerHTML = upcoming.length
    ? upcoming.map(e => `<li class="it"><span>${esc(e.title)}</span><small>${shortDate(e.date)}<br>${remText(e)}</small></li>`).join('')
    : '<p class="muted">Add a class or deadline to see reminders.</p>';
  saveEV();
}

function pick(d) {
  if (!d) return;
  sel = d;
  const x = new Date(d + 'T00:00');
  viewMonth = new Date(x.getFullYear(), x.getMonth(), 1);
  renderCal();
}
function mon(d) {
  const now = new Date();
  viewMonth = d ? new Date(viewMonth.getFullYear(), viewMonth.getMonth() + d, 1) : new Date(now.getFullYear(), now.getMonth(), 1);
  if (!d) sel = fmt(now);
  renderCal();
}

function setTp(t) {
  evType = t;
  seg('#etp', EVENT_TYPES, t, 'setTp');
  if (!remTouched) $('#erm').value = DEFAULT_REM[t];
}
function eAll() { $('#et').disabled = $('#ee').disabled = $('#eal').checked; }

function openEv(id, d) {
  editId = id;
  const e = id != null ? EV.find(x => x.id === id) : null;
  remTouched = !!e;
  $('#ehd').textContent = e ? 'Edit event' : 'New event';
  $('#etl').value = e ? e.title : '';
  $('#ed').value = e ? e.date : (d || sel);
  $('#et').value = e ? e.time || '' : '09:00';
  $('#ee').value = e ? e.end || '' : '10:00';
  $('#eal').checked = e ? !!e.all : false;
  $('#elc').value = (e && e.loc) || '';
  $('#enn').value = (e && e.note) || '';
  $('#ere').value = '0';
  $('#ere').disabled = !!e;
  setTp(e ? e.type : 'class');
  if (e) { const m = remMins(e); $('#erm').value = m == null ? '' : m; }
  eAll();
  $('#edel').hidden = !e;
  $('#eov').classList.add('on');
  setTimeout(() => $('#etl').focus(), 30);
}
function closeEv() { $('#eov').classList.remove('on'); }

function saveEv() {
  const all = $('#eal').checked;
  const o = {
    title: $('#etl').value.trim() || '(No title)',
    type: evType,
    date: $('#ed').value || sel,
    time: all ? '' : $('#et').value,
    end: all ? '' : $('#ee').value,
    all,
    loc: $('#elc').value.trim(),
    note: $('#enn').value.trim(),
    rem: $('#erm').value === '' ? null : +$('#erm').value
  };
  if (editId != null) {
    Object.assign(EV.find(x => x.id === editId), o);
  } else {
    const repeats = +$('#ere').value || 1;
    for (let k = 0; k < repeats; k++) {
      EV.push({ ...o, id: uid++, date: fmt(addDays(new Date(o.date + 'T00:00'), 7 * k)) });
    }
  }
  closeEv();
  pick(o.date);
}
function delEv() { if (editId != null) del(editId); closeEv(); }
function del(i) { EV.splice(EV.findIndex(e => e.id === i), 1); renderCal(); }

function dg(ev, i) { ev.dataTransfer.setData('text/plain', i); ev.dataTransfer.effectAllowed = 'move'; }
function dp(ev, d) {
  ev.preventDefault();
  const e = EV.find(x => x.id == ev.dataTransfer.getData('text/plain'));
  if (e) { e.date = d; sel = d; renderCal(); }
}

/* ---------------------------------------------------------------------
   TIMETABLE IMPORT + SCHOOL YEAR (works with any schedule system)
   --------------------------------------------------------------------- */
const TT_PROMPT = `You are reading a class timetable. It can be any system: a rotating cycle (Day 1, Day 2, Day A to F, Cycle 1 to 6), weekdays (Mon to Fri), alternating weeks (Week A / Week B), or a mix.
Return ONLY a JSON array, no other text and no markdown. Each item is one class:
{"title":"Math","block":"A Block","days":["Day 1"],"start":"08:40","end":"09:55","location":""}
Rules:
- Include only real classes, labs, tutorials or study periods (for example Math, English, Spare). Do NOT include breaks, lunch, travel time, recess, passing time or empty cells.
- "title" is the subject without the block, so "Computer Science (B Block)" becomes title "Computer Science" and block "B Block".
- "days" holds the exact labels the class appears under: "Day 1", "Day A", "Cycle 3", or weekday names Mon, Tue, Wed, Thu, Fri. If the timetable also alternates weeks, add the week label too, for example ["Mon","Week A"]. If the same class is under several labels at the same time, list them all.
- Every cell is a separate item. The same subject at different times or under different labels with different times is separate items.
- "start" and "end" come from the time label of that row or column, in 24-hour HH:MM (1:25 PM becomes 13:25).
- "location" is optional; use "" if none is shown.
- If you cannot read any classes, return [].`;

const SYCAL_PROMPT = today => `You are reading a school or university year calendar. Today is ${today}; use it to pick the right years.
Return ONLY a JSON object, no other text and no markdown:
{"start":"YYYY-MM-DD","end":"YYYY-MM-DD","noSchool":[{"name":"Winter break","start":"YYYY-MM-DD","end":"YYYY-MM-DD"}]}
Rules:
- "start" is the first day of classes and "end" is the last day of classes.
- "noSchool" lists every day or range with no classes: holidays, fall, winter and spring/March breaks, PD or professional activity days, reading weeks, long weekends. A single day uses the same date for start and end.
- Only include dates you can actually read. Never invent dates. Omit a field you cannot find.`;

/* ----- file reading: image / pdf / html / ics / text ----- */

/* Resize an image file (keeps text readable, keeps the request small). */
function fileToDataURL(file, maxDim = 1800) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, maxDim / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * s);
      cv.height = Math.round(img.height * s);
      const g = cv.getContext('2d');
      g.fillStyle = '#fff';                       // avoid black backgrounds on transparent PNGs
      g.fillRect(0, 0, cv.width, cv.height);
      g.drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      resolve(cv.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Unsupported image')); };
    img.src = url;
  });
}

/* Load PDF.js from the CDN only when a PDF is actually uploaded. */
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = PDFJS + 'pdf.min.js';
    s.onload = () => { pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; resolve(window.pdfjsLib); };
    s.onerror = () => reject(new Error('Couldn’t load the PDF reader. Check your connection.'));
    document.head.appendChild(s);
  });
}

/* PDF -> text lines (cells on the same row joined with " | "). Scanned PDFs
   with no text are rendered to images for the vision model instead. */
async function readPdf(file) {
  const lib = await loadPdfJs();
  const pdf = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages = Math.min(pdf.numPages, 8);
  let text = '';
  for (let p = 1; p <= pages; p++) {
    const tc = await (await pdf.getPage(p)).getTextContent();
    const rows = {};
    tc.items.forEach(it => {
      if (!it.str.trim()) return;
      const y = Math.round(it.transform[5] / 3);                 // group items on the same line
      (rows[y] = rows[y] || []).push({ x: it.transform[4], t: it.str.trim() });
    });
    Object.keys(rows).map(Number).sort((a, b) => b - a)          // top of page first
      .forEach(y => { text += rows[y].sort((a, b) => a.x - b.x).map(c => c.t).join(' | ') + '\n'; });
    text += '\n';
  }
  if (text.replace(/\s/g, '').length >= 40) return { kind: 'text', text: text.slice(0, 40000) };

  const images = [];                                              // scanned PDF: send page images
  for (let p = 1; p <= Math.min(pdf.numPages, 3); p++) {
    const page = await pdf.getPage(p), vp = page.getViewport({ scale: 1.6 });
    const cv = document.createElement('canvas');
    cv.width = vp.width; cv.height = vp.height;
    await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    images.push(cv.toDataURL('image/jpeg', 0.85));
  }
  return { kind: 'image', images };
}

/* HTML -> readable text (table rows become "cell | cell | cell" lines). */
function readHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,noscript').forEach(n => n.remove());
  doc.querySelectorAll('tr').forEach(tr => {
    const cells = [...tr.children].map(c => c.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
    tr.textContent = cells.join(' | ');
  });
  doc.querySelectorAll('tr,li,p,div,br,h1,h2,h3,h4,h5,h6,dt,dd').forEach(n => n.append('\n'));
  return (doc.body.textContent || '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim().slice(0, 40000);
}

/* One entry point for every file type.
   Returns {kind:'image', images:[...]}, {kind:'text', text}, or {kind:'ics', text}. */
async function loadSource(f) {
  const name = (f.name || '').toLowerCase(), type = f.type || '';
  if (type.startsWith('image/')) return { kind: 'image', images: [await fileToDataURL(f)] };
  if (type === 'application/pdf' || name.endsWith('.pdf')) return readPdf(f);
  if (name.endsWith('.ics') || name.endsWith('.ical') || type === 'text/calendar') return { kind: 'ics', text: await f.text() };
  if (name.endsWith('.html') || name.endsWith('.htm') || type === 'text/html') return { kind: 'text', text: readHtml(await f.text()) };
  if (/\.(txt|csv|tsv|md)$/.test(name) || type.startsWith('text/')) return { kind: 'text', text: (await f.text()).slice(0, 40000) };
  throw new Error('Unsupported file. Use an image, PDF, HTML, .ics or text file.');
}

/* Ask the AI about a loaded source (vision model for images, text model otherwise). */
function askSource(src, prompt) {
  return src.kind === 'image'
    ? callAI(prompt, { image: src.images, model: CONFIG.VISION_MODEL, temperature: 0 })
    : callAI(prompt + '\n\nContent:\n' + src.text, { temperature: 0 });
}

/* ----- .ics calendar parsing (runs locally, no AI) ----- */
function icsDate(val) {
  const m = String(val).match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  if (!m[4]) return { ymd: `${m[1]}-${m[2]}-${m[3]}`, hm: '', all: true };
  if (m[7]) {                                                      // UTC time -> local
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
    return { ymd: fmt(d), hm: pad(d.getHours()) + ':' + pad(d.getMinutes()), all: false };
  }
  return { ymd: `${m[1]}-${m[2]}-${m[3]}`, hm: m[4] + ':' + m[5], all: false };
}
function parseICS(text) {
  const evs = [];
  let cur = null;
  text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/).forEach(line => {
    if (line === 'BEGIN:VEVENT') { cur = { ex: [] }; return; }
    if (line === 'END:VEVENT') { if (cur && cur.s) evs.push(cur); cur = null; return; }
    if (!cur) return;
    const i = line.indexOf(':');
    if (i < 0) return;
    const key = line.slice(0, i).split(';')[0].toUpperCase(), val = line.slice(i + 1);
    const clean = v => v.replace(/\\n/gi, ' ').replace(/\\([,;])/g, '$1').trim();
    if (key === 'SUMMARY') cur.title = clean(val);
    else if (key === 'LOCATION') cur.loc = clean(val);
    else if (key === 'DTSTART') cur.s = icsDate(val);
    else if (key === 'DTEND') cur.e = icsDate(val);
    else if (key === 'RRULE') cur.rr = val;
    else if (key === 'EXDATE') val.split(',').forEach(x => { const d = icsDate(x); if (d) cur.ex.push(d.ymd); });
  });
  return evs;
}
/* Dates an event happens on (handles simple DAILY / WEEKLY repeat rules). */
function icsDates(ev, limit) {
  const base = ev.s.ymd;
  if (!ev.rr) return [base];
  const r = {};
  ev.rr.split(';').forEach(p => { const [k, v] = p.split('='); r[k] = v; });
  const until = r.UNTIL ? (icsDate(r.UNTIL) || {}).ymd : null;
  const end = [until, limit].filter(Boolean).sort()[0];
  const max = Math.min(+(r.COUNT || 1e9), 1500), inter = +r.INTERVAL || 1;
  const start = new Date(base + 'T00:00'), res = [];
  if (r.FREQ === 'DAILY') {
    for (let d = start; fmt(d) <= end && res.length < max; d = addDays(d, inter)) res.push(fmt(d));
    return res;
  }
  if (r.FREQ === 'WEEKLY') {
    const map = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
    const days = (r.BYDAY ? r.BYDAY.split(',').map(x => map[x.slice(-2)]) : [start.getDay()])
      .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    const wk0 = addDays(start, -((start.getDay() + 6) % 7));       // Monday of the first week
    for (let w = 0; res.length < max; w += inter) {
      const ws = addDays(wk0, 7 * w);
      if (fmt(ws) > end) break;
      for (const dow of days) {
        const ds = fmt(addDays(ws, (dow + 6) % 7));
        if (ds < base) continue;
        if (ds > end || res.length >= max) break;
        res.push(ds);
      }
    }
    return res;
  }
  return [base];
}

/* ----- parsing the AI's timetable reply ----- */
const WEEKDAY_NUM = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5 };   // weekends deliberately absent
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const natSort = (a, b) => a.localeCompare(b, undefined, { numeric: true });

/* Split labels into weekdays, cycle days (Day 1 -> "1") and weeks (Week A -> "A"). */
function normDays(v) {
  const tokens = Array.isArray(v) ? v : String(v == null ? '' : v).split(/[,\/&]+/);
  const wd = new Set(), cyc = new Set(), wk = new Set();
  tokens.forEach(t => {
    t = String(t).trim();
    if (!t) return;
    if (/^week\b/i.test(t)) { wk.add(t.replace(/^week\s*/i, '').trim().toUpperCase()); return; }
    if (/^(mon|tue|wed|thu|fri)/i.test(t)) { wd.add(WEEKDAY_NUM[t.slice(0, 3).toLowerCase()]); return; }
    if (/^(sat|sun)/i.test(t)) return;                            // weekends ignored
    if (/^[MTWRF]{2,}$/i.test(t)) {                               // letter codes: MWF, TR (R = Thursday)
      t.toUpperCase().split('').forEach(c => wd.add({ M: 1, T: 2, W: 3, R: 4, F: 5 }[c]));
      return;
    }
    const lab = t.replace(/^(day|cycle)\s*/i, '').trim().toUpperCase();
    if (lab) cyc.add(lab);
  });
  return { wd: [...wd], cyc: [...cyc], wk: [...wk] };
}

/* "9:30", "9:30 AM", "1 pm", "13:30" -> "HH:MM", or '' if unreadable. */
function normTime(v) {
  const m = String(v == null ? '' : v).trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])?\.?(?:m\.?)?$/i);
  if (!m) return '';
  let h = +m[1];
  const min = m[2] ? +m[2] : 0, ap = (m[3] || '').toLowerCase();
  if (ap === 'p' && h < 12) h += 12;
  if (ap === 'a' && h === 12) h = 0;
  // No AM/PM given: classes don't start at 1 to 6 in the morning, so assume PM.
  if (!ap && h >= 1 && h <= 6) h += 12;
  if (h > 23 || min > 59) return '';
  return pad(h) + ':' + pad(min);
}

const NOT_CLASS = /\b(break|lunch|travel|recess|passing|transition|dismissal)\b/i;

/* Pull the JSON out of the reply and validate every class. */
function parseTimetable(raw) {
  const text = unfence(String(raw));
  const i = [text.indexOf('['), text.indexOf('{')].filter(x => x >= 0);
  const j = Math.max(text.lastIndexOf(']'), text.lastIndexOf('}'));
  if (!i.length || j < 0) return [];
  const data = JSON.parse(text.slice(Math.min(...i), j + 1));
  const arr = Array.isArray(data) ? data : (data.classes || data.timetable || []);
  if (!Array.isArray(arr)) return [];

  const seen = new Set(), out = [];
  arr.forEach(c => {
    if (!c || typeof c !== 'object') return;
    let title = String(c.title || c.name || c.course || '').trim();
    let block = String(c.block || '').trim();
    const mb = title.match(/^(.*?)\s*\(([^)]*block[^)]*)\)\s*$/i);   // "Math (A Block)"
    if (mb) { title = mb[1].trim(); block = block || mb[2].trim(); }
    if (!title || title.toLowerCase() === 'undefined' || NOT_CLASS.test(title)) return;

    const { wd, cyc, wk } = normDays(c.days != null ? c.days : c.day);
    // A range like "8:40 AM - 9:55 AM" may arrive in "start"
    const rng = String(c.start || c.time || '').split(/\s*(?:–|—|-|to)\s*/i);
    const start = normTime(rng[0]);
    const end = normTime(c.end || rng[1]);
    if (!start || (!wd.length && !cyc.length)) return;                // skip bad rows

    const k = title + '|' + wd.join('') + cyc.join('') + wk.join('') + '|' + start;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ title, block, wd, cyc, wk, start, end: end > start ? end : '', loc: String(c.location || c.room || '').trim() });
  });
  return out;
}

/* ----- school year settings (first day, last day, breaks, cycle start) ----- */
let SY = { start: '', end: '', first: 1, firstWk: 1, off: [] };
let LAST_TT = [];                                   // last parsed classes, so we can re-apply them
const syKey = () => 'azcend_sy_' + (user ? user.email : 'guest');
const ttKey = () => 'azcend_tt_' + (user ? user.email : 'guest');

function defaultSY() {
  const t = new Date(), y = t.getMonth() >= 6 ? t.getFullYear() + 1 : t.getFullYear();
  return { start: fmt(t), end: y + '-06-30', first: 1, firstWk: 1, off: [] };   // user confirms/edits these
}
function loadSY() {
  SY = Object.assign(defaultSY(), LS.get(syKey(), {}));
  LAST_TT = LS.get(ttKey(), []);
  rSY();
}
function saveSY() { LS.set(syKey(), SY); }
function rSY() {
  if (!$('#sy-start')) return;
  $('#sy-start').value = SY.start;
  $('#sy-end').value = SY.end;
  $('#sy-first').value = SY.first;
  if ($('#sy-fwk')) $('#sy-fwk').value = SY.firstWk;
  $('#sy-off').innerHTML = SY.off.length
    ? SY.off.map((o, i) => `<li class="it"><span><b>${esc(o.n)}</b><div class="muted">${shortDate(o.s)}${o.e !== o.s ? ' to ' + shortDate(o.e) : ''}</div></span><button class="chip" style="margin-left:auto" onclick="rmOff(${i})" aria-label="Remove">×</button></li>`).join('')
    : '<p class="muted">No breaks added yet.</p>';
  $('#sy-re').hidden = !LAST_TT.length;
}
function syChange() {
  SY.start = $('#sy-start').value;
  SY.end = $('#sy-end').value;
  SY.first = +$('#sy-first').value || 1;
  if ($('#sy-fwk')) SY.firstWk = +$('#sy-fwk').value || 1;
  saveSY();
}
function pushOff(n, s, e) {
  if (!ISO.test(s)) return;
  if (!ISO.test(e) || e < s) e = s;
  if (SY.off.some(o => o.s === s && o.e === e)) return;              // no duplicates
  SY.off.push({ n: n || 'No school', s, e });
  SY.off.sort((a, b) => a.s.localeCompare(b.s));
}
function addOff() {
  const n = $('#sy-on').value.trim(), s = $('#sy-os').value, e = $('#sy-oe').value || s;
  if (!s) { $('#symsg').textContent = 'Pick the first day of the break.'; return; }
  pushOff(n, s, e);
  $('#sy-on').value = $('#sy-os').value = $('#sy-oe').value = '';
  saveSY(); rSY();
  $('#symsg').textContent = 'Break added. Press “Re-apply to calendar” to update your classes.';
}
function rmOff(i) { SY.off.splice(i, 1); saveSY(); rSY(); }

/* School calendar from ANY file: .ics is read locally; everything else by AI. */
const NO_SCHOOL = /no school|no classes|holiday|break|pd day|p\.d\.|professional|closed|day off|vacation|reading week|statutory|thanksgiving|christmas|easter|labou?r day|remembrance|family day|civic|victoria day|good friday|teacher/i;
async function importCal(f) {
  const msg = $('#symsg');
  if (!f) return;
  msg.textContent = 'Reading your school calendar…';
  try {
    const src = await loadSource(f);
    if (src.kind === 'ics') {                                        // local, no AI, no credit used
      let n = 0;
      parseICS(src.text).forEach(ev => {
        const title = ev.title || '', s = ev.s.ymd;
        let e = ev.e ? (ev.e.all ? fmt(addDays(new Date(ev.e.ymd + 'T00:00'), -1)) : ev.e.ymd) : s;
        if (e < s) e = s;
        if (/first day/i.test(title) && /school|class/i.test(title)) SY.start = s;
        else if (/last day/i.test(title) && /school|class/i.test(title)) SY.end = s;
        else if (NO_SCHOOL.test(title)) { pushOff(title, s, e); n++; }
      });
      saveSY(); rSY();
      msg.textContent = `Calendar file read: ${n} no-school entries found. Check the dates, then press “Re-apply to calendar”.`;
      return;
    }
    if (!hasAI()) { msg.textContent = 'Add your AI key in script.js to read this file automatically. You can enter dates by hand below, or use an .ics file.'; return; }
    if (!usePro()) return;
    const reply = unfence(await askSource(src, SYCAL_PROMPT(fmt(new Date()))));
    const d = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1));
    if (ISO.test(d.start || '')) SY.start = d.start;
    if (ISO.test(d.end || '')) SY.end = d.end;
    (Array.isArray(d.noSchool) ? d.noSchool : []).forEach(o => pushOff(String(o.name || 'No school'), o.start, o.end));
    saveSY(); rSY();
    msg.textContent = `Calendar read: ${SY.off.length} no-school entries. Check the dates, then press “Re-apply to calendar”.`;
  } catch (e) {
    console.error('School calendar error:', e);
    msg.textContent = 'Couldn’t read that calendar: ' + e.message;
  }
}

/* Put the classes on the calendar for every school day between first and last day. */
function applyTimetable(classes) {
  if (!ISO.test(SY.start) || !ISO.test(SY.end) || SY.end < SY.start) {
    throw new Error('Set a valid first day and last day of school first.');
  }
  const isOff = ds => SY.off.some(o => ds >= o.s && ds <= o.e);
  const cycLabels = [...new Set(classes.flatMap(c => c.cyc))].sort(natSort);   // e.g. ["1","2"]
  const wkLabels = [...new Set(classes.flatMap(c => c.wk))].sort(natSort);     // e.g. ["A","B"]
  const N = cycLabels.length, M = wkLabels.length;

  for (let i = EV.length; i--;) if (EV[i].tt) EV.splice(i, 1);       // replace any earlier import

  let count = 0, added = 0, skipped = 0, weekCount = -1, lastMon = '';
  for (let d = new Date(SY.start + 'T00:00'); fmt(d) <= SY.end; d = addDays(d, 1)) {
    const dow = d.getDay(), ds = fmt(d);
    if (dow === 0 || dow === 6) continue;                            // weekends: no school
    if (isOff(ds)) { skipped++; continue; }                          // holidays and breaks

    const mon = fmt(addDays(d, -((dow + 6) % 7)));                   // Monday of this week
    if (mon !== lastMon) { weekCount++; lastMon = mon; }             // week rotation advances on school weeks
    const cyc = N ? cycLabels[(count + SY.first - 1) % N] : null;    // cycle day advances on school days
    const wk = M ? wkLabels[(weekCount + SY.firstWk - 1) % M] : null;
    count++;

    classes.forEach(c => {
      if (c.wd.length && !c.wd.includes(dow)) return;                // weekday match (if given)
      if (c.cyc.length && !c.cyc.includes(cyc)) return;              // cycle-day match (if given)
      if (c.wk.length && !c.wk.includes(wk)) return;                 // week match (if given)
      EV.push({
        id: uid++, title: c.title, type: 'class', date: ds, time: c.start, end: c.end, loc: c.loc,
        note: [c.block, c.cyc.length ? 'Day ' + cyc : '', c.wk.length ? 'Week ' + wk : ''].filter(Boolean).join(' · '),
        tt: true
      });
      added++;
    });
  }
  renderCal();
  return { added, count, skipped, N, M };
}

/* Timetable from a .ics file: its events ARE the classes (no AI, no cycle maths). */
function importTTfromICS(text) {
  const limit = ISO.test(SY.end) ? SY.end : fmt(addDays(new Date(), 400));
  const isOff = ds => SY.off.some(o => ds >= o.s && ds <= o.e);
  for (let i = EV.length; i--;) if (EV[i].tt) EV.splice(i, 1);
  let added = 0;
  parseICS(text).forEach(ev => {
    if (!ev.s.hm || !ev.title) return;                               // timed events only
    icsDates(ev, limit).forEach(ds => {
      if (ev.ex.includes(ds) || isOff(ds) || added >= 3000) return;
      EV.push({ id: uid++, title: ev.title, type: 'class', date: ds, time: ev.s.hm,
        end: ev.e && !ev.e.all && ev.e.hm > ev.s.hm ? ev.e.hm : '', loc: ev.loc || '', tt: true });
      added++;
    });
  });
  renderCal();
  return added;
}

async function importTT(f) {
  const msg = $('#imsg');
  if (!f) return;
  msg.textContent = 'Reading your timetable…';
  try {
    const src = await loadSource(f);

    if (src.kind === 'ics') {                                        // calendar file: local
      const n = importTTfromICS(src.text);
      msg.textContent = n ? `Added ${n} class events from your calendar file.`
        : 'No timed events found in that file. If it is your school calendar, use “Upload school calendar” instead.';
      return;
    }
    if (!hasAI()) { msg.textContent = f.name + ' received. Add your AI key in script.js to read timetables automatically.'; return; }
    if (!usePro()) return;

    const classes = parseTimetable(await askSource(src, TT_PROMPT));
    if (!classes.length) throw new Error('No classes found');
    LAST_TT = classes;
    LS.set(ttKey(), LAST_TT);
    rSY();
    msg.textContent = describeApply(classes, applyTimetable(classes));
  } catch (e) {
    console.error('Timetable import error:', e);
    msg.textContent = e.message === 'No classes found'
      ? 'I couldn’t find any classes in that file. Try a clearer image or another format (PDF, HTML or .ics).'
      : 'Couldn’t import that timetable: ' + e.message;
  }
}
function reapplyTT() {
  const msg = $('#symsg');
  try { msg.textContent = describeApply(LAST_TT, applyTimetable(LAST_TT)); }
  catch (e) { msg.textContent = e.message; }
}
function describeApply(classes, r) {
  const sys = [r.N ? r.N + '-day cycle' : '', r.M ? r.M + '-week rotation' : ''].filter(Boolean).join(' + ');
  return `Added ${classes.length} classes as ${r.added} calendar events across ${r.count} school days`
    + (sys ? ` (${sys})` : '') + `, ${shortDate(SY.start)} to ${shortDate(SY.end)}, skipping ${r.skipped} break day${r.skipped === 1 ? '' : 's'}.`
    + (SY.off.length ? '' : ' Add your holidays and breaks in School year, then press Re-apply.');
}
function clearTT() {
  for (let i = EV.length; i--;) if (EV[i].tt) EV.splice(i, 1);
  renderCal();
  $('#symsg').textContent = 'Imported classes removed from the calendar.';
}
const dz = $('#dz');
['dragenter', 'dragover'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.add('over'); }));
['dragleave', 'drop'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.remove('over'); }));
dz.addEventListener('drop', e => importTT(e.dataTransfer.files[0]));

/* ---------------------------------------------------------------------
   7. MEALS + GROCERY LIST
   --------------------------------------------------------------------- */
let mealMode = 'cook';
const MEAL_MODES = [['cook', 'Cook'], ['order', 'Order in'], ['quick', 'Quick bite']];

function setMd(m) {
  mealMode = m;
  seg('#seg', MEAL_MODES, m, 'setMd');
  $('#mi').hidden = m !== 'cook';
  $('#mr').hidden = true;
}

/* [FIX 2] The AI is told the exact layout, then the reply is cleaned and
   rendered inside a container (.res.md) with uniform spacing. */
const MEAL_FORMAT = `Format rules (follow exactly):
- Plain text only. Do NOT use emojis, symbols, icons or tables.
- Use a numbered list written as "1.", "2.", "3." (digits followed by a period).
- Every idea uses the same three lines: the dish name in bold, then "Ingredients:" with a short list, then "Method:" with one or two sentences and the time.
- No intro sentence and no closing sentence.`;

async function meal() {
  const v = id => $(id).value || 'any';
  const prompt = `Mode: ${mealMode}. Ingredients: ${$('#mi').value || 'none'}. Cuisine: ${v('#mc')}. Diet: ${v('#mdi')}. Budget: ${v('#mbd')}. Time: ${v('#mtm')}. Kitchen: ${v('#mkt')}. Suggest 3 simple ideas for a university student.\n\n${MEAL_FORMAT}`;

  const out = $('#mr');
  out.hidden = false;
  out.className = 'res';                 // plain look while loading

  if (!hasAI()) {
    out.textContent = 'Add your AI key in script.js to get meal ideas.';
    return;
  }
  if (!usePro()) {
    out.hidden = true;
    return;
  }

  out.textContent = 'Thinking…';

  try {
    const reply = stripEmoji(await callAI(prompt));        // remove any emojis the model still adds
    const cleanHTML = DOMPurify.sanitize(marked.parse(reply));
    out.className = 'res md';            // .md = normal whitespace + equal spacing (see CSS)
    out.innerHTML = cleanHTML;
  } catch (e) {
    console.error('AI Meal Error:', e);
    out.className = 'res';
    out.textContent = 'Couldn’t reach the AI. Try again.';
  }
}

function addG() {
  const v = $('#gi').value.trim();
  if (!v) return;
  GL.push({ t: v, d: false });
  $('#gi').value = '';
  rG();
}
function rG() {
  $('#gl').innerHTML = GL.map((g, i) => `<li class="it ${g.d ? 'd' : ''}"><input type="checkbox" ${g.d ? 'checked' : ''} onchange="GL[${i}].d=this.checked;rG()"><span>${esc(g.t)}</span><button class="chip" style="padding:2px 8px;margin-left:auto" onclick="GL.splice(${i},1);rG()" aria-label="Remove">×</button></li>`).join('')
    || '<p class="muted">Your list is empty.</p>';
}

/* ---------------------------------------------------------------------
   8. SELF RELIANCE: REVIEW SCHEDULER, CHECKLIST, HABITS
   --------------------------------------------------------------------- */
function addExam() {
  const t = $('#rt').value.trim(), d = $('#rd').value;
  if (!t || !d) return;
  const exam = new Date(d + 'T00:00'), today = dayStart();
  [14, 7, 3, 1].forEach(k => {
    const x = addDays(exam, -k);
    if (x >= today) R.push({ t, x, k, done: false });
  });
  R.sort((a, b) => a.x - b.x);
  $('#rt').value = '';
  renderRev();
}
function renderRev() {
  $('#rev').innerHTML = R.map((r, i) => `<li class="it ${r.done ? 'd' : ''}"><input type="checkbox" ${r.done ? 'checked' : ''} onchange="R[${i}].done=this.checked;renderRev()"><span>${esc(r.t)}</span><small>${r.x.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}<br>${r.k} day${r.k > 1 ? 's' : ''} before</small></li>`).join('');
  $('#revE').hidden = R.length > 0;
}

function addCk() {
  const c = $('#cc').value.trim().replace(/['"]/g, ''), t = $('#ci').value.trim();
  if (!c || !t) return;
  (C[c] = C[c] || []).push({ t, d: false });
  $('#ci').value = '';
  renderCk();
}
function toggleCk(ci, i, v) { C[Object.keys(C)[ci]][i].d = v; renderCk(); }
function renderCk() {
  $('#ck').innerHTML = Object.keys(C).map((c, ci) =>
    `<h3 style="margin-top:12px">${esc(c)}</h3><ul>${
      C[c].map((x, i) => `<li class="it ${x.d ? 'd' : ''}"><input type="checkbox" ${x.d ? 'checked' : ''} onchange="toggleCk(${ci},${i},this.checked)"><span>${esc(x.t)}</span></li>`).join('')
    }</ul>`).join('') || '<p class="muted">No readings yet.</p>';
}

function addHab() {
  const n = $('#hn').value.trim();
  if (!n) return;
  H.push({ n, d: Array(7).fill(false) });
  $('#hn').value = '';
  renderHab();
}
function renderHab() {
  $('#ht').innerHTML = '<tr><th></th>' + ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => `<th>${d}</th>`).join('') + '</tr>'
    + H.map((h, i) => `<tr><td>${esc(h.n)}</td>${h.d.map((v, j) => `<td><input type="checkbox" ${v ? 'checked' : ''} aria-label="Day ${j + 1}" onchange="H[${i}].d[${j}]=this.checked"></td>`).join('')}</tr>`).join('');
}

/* ---------------------------------------------------------------------
   9. AUTH + PROFILE
   --------------------------------------------------------------------- */
const SWATCHES = [['#e6dcef', '#cdb9e3'], ['#f3e6ef', '#cdb9e3'], ['#ddd0ec', '#a98ccf'], ['#efd9de', '#cdb9e3'], ['#e9e0f2', '#bfa9d6'], ['#cdb9e3', '#f3ece1']];
const DEFAULT_AVATAR = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" class="def" stroke="#5a4580" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>';
const ANIMALS = [
  { n: 'Bear', bg: '#e6dcef', c: '#c98a6b', m: '#e9c3a6', ear: 'r' },
  { n: 'Cat', bg: '#efd9de', c: '#9a94a8', m: '#d9d4e0', ear: 'p' },
  { n: 'Fox', bg: '#f3e3d0', c: '#e08a4a', m: '#f7e9d8', ear: 'p' },
  { n: 'Bunny', bg: '#e3daf0', c: '#f4f0ea', m: '#ffffff', ear: 'l', ei: '#f0b6c4' },
  { n: 'Panda', bg: '#e9e4ee', c: '#ffffff', m: '#f1ecf2', ear: 'r', ec: '#2a2230', patch: 1 },
  { n: 'Dog', bg: '#e8e0f2', c: '#d8b48a', m: '#f1dfc6', ear: 'f', ec: '#a77c52' },
  { n: 'Koala', bg: '#dcd3ea', c: '#aaa5b8', m: '#cfcad9', ear: 'r', big: 1, ec: '#8e889d' },
  { n: 'Mouse', bg: '#efe0ea', c: '#d9d2dc', m: '#f4eef6', ear: 'r', big: 1, ei: '#f0b6c4' }
];

function earsSvg(a) {
  const ec = a.ec || a.c;
  switch (a.ear) {
    case 'r': {
      const r = a.big ? 13 : 10;
      return `<circle cx="26" cy="32" r="${r}" fill="${ec}"/><circle cx="74" cy="32" r="${r}" fill="${ec}"/>`
        + (a.ei ? `<circle cx="26" cy="32" r="${r * .55}" fill="${a.ei}"/><circle cx="74" cy="32" r="${r * .55}" fill="${a.ei}"/>` : '');
    }
    case 'p':
      return `<polygon points="18,44 24,14 46,30" fill="${ec}"/><polygon points="82,44 76,14 54,30" fill="${ec}"/><polygon points="24,38 27,22 38,31" fill="#f0b6c4" opacity=".7"/><polygon points="76,38 73,22 62,31" fill="#f0b6c4" opacity=".7"/>`;
    case 'l':
      return `<ellipse cx="36" cy="22" rx="8" ry="20" fill="${ec}"/><ellipse cx="64" cy="22" rx="8" ry="20" fill="${ec}"/><ellipse cx="36" cy="24" rx="4" ry="14" fill="${a.ei}"/><ellipse cx="64" cy="24" rx="4" ry="14" fill="${a.ei}"/>`;
    case 'f':
      return `<ellipse cx="20" cy="52" rx="9" ry="18" fill="${ec}" transform="rotate(12 20 52)"/><ellipse cx="80" cy="52" rx="9" ry="18" fill="${ec}" transform="rotate(-12 80 52)"/>`;
    default:
      return '';
  }
}

function animal(a) {
  const eye = '#2a2230';
  const eyeR = a.patch ? 2.4 : 3.6, eyeFill = a.patch ? '#fff' : eye;
  const patches = a.patch
    ? `<ellipse cx="38" cy="54" rx="6.5" ry="8" fill="${eye}" transform="rotate(-20 38 54)"/><ellipse cx="62" cy="54" rx="6.5" ry="8" fill="${eye}" transform="rotate(20 62 54)"/>`
    : '';
  const shine = a.patch ? '' : '<circle cx="39" cy="52.8" r="1.2" fill="#fff"/><circle cx="63" cy="52.8" r="1.2" fill="#fff"/>';
  return `<svg viewBox="0 0 100 100" aria-label="${a.n}"><circle cx="50" cy="50" r="50" fill="${a.bg}"/>${earsSvg(a)}<ellipse cx="50" cy="58" rx="30" ry="27" fill="${a.c}"/><ellipse cx="50" cy="68" rx="15" ry="10.5" fill="${a.m}"/>${patches}<circle cx="38" cy="54" r="${eyeR}" fill="${eyeFill}"/><circle cx="62" cy="54" r="${eyeR}" fill="${eyeFill}"/>${shine}<ellipse cx="50" cy="63" rx="4" ry="3" fill="${eye}"/><path d="M44 69q6 6 12 0" stroke="${eye}" fill="none" stroke-width="2" stroke-linecap="round"/><circle cx="28" cy="64" r="4" fill="#f09db4" opacity=".45"/><circle cx="72" cy="64" r="4" fill="#f09db4" opacity=".45"/></svg>`;
}

function paint(el) {
  const av = user && user.av;
  el.style.background = '';
  if (!user) { el.innerHTML = DEFAULT_AVATAR; return; }
  if (av && av.src) { el.innerHTML = `<img src="${av.src}" alt="" referrerpolicy="no-referrer">`; return; }
  if (av && av.a != null) { el.innerHTML = animal(ANIMALS[av.a]); return; }
  const c = SWATCHES[(av && av.i) || 0];
  el.style.background = `linear-gradient(135deg,${c[0]},${c[1]})`;
  el.innerHTML = (user.name[0] || '?').toUpperCase();
}

function togglePick() { $('#pick').hidden = !$('#pick').hidden; }
function setName(v) {
  if (!user) return;
  user.name = v.trim() || user.email.split('@')[0];
  saveUser();
  paint($('#av')); paint($('#avbig'));
  $('#pn').textContent = 'Signed in as ' + user.name + '.';
}

function renderAv() {
  rInfo();
  paint($('#av')); paint($('#avbig'));
  const av = user && user.av;
  $('#avgrid').innerHTML = ANIMALS.map((a, i) => `<button class="ava${av && av.a === i ? ' on' : ''}" onclick="setAv({a:${i}})" aria-label="${a.n}">${animal(a)}</button>`).join('');
  $('#sws').innerHTML = user
    ? SWATCHES.map((s, i) => `<button class="sw ${av && av.i === i && av.a == null && !av.src ? 'on' : ''}" style="background:linear-gradient(135deg,${s[0]},${s[1]})" onclick="setAv({i:${i}})" aria-label="Color ${i + 1}">${esc((user.name[0] || '?').toUpperCase())}</button>`).join('')
    : '';
  $('#pn').textContent = user ? 'Signed in as ' + user.name + '.' : '';
  if ($('#dn') && document.activeElement !== $('#dn')) $('#dn').value = user ? user.name : '';
}
function setAv(a) { user.av = a; saveUser(); renderAv(); }
function photo(f) {
  if (!f) return;
  const r = new FileReader();
  r.onload = () => setAv({ src: r.result });
  r.readAsDataURL(f);
}
function avClick() { user ? go('profile') : open_(); }
function start() { user ? go('transition') : open_(); }

/* --- login / sign-up modal --- */
function mode(x) {
  authMode = x;
  const up = x === 'up';
  $('#an').hidden = !up;
  $('#ot').textContent = up ? 'Get started with AZCEND' : 'Welcome back';
  $('#os').textContent = up ? 'Create your account to save your calendar and habits.' : 'Log in to pick up where you left off.';
  $('#ob').textContent = up ? 'Get started' : 'Log in';
  $('#osw').textContent = up ? 'I already have an account' : 'Create an account';
  authErr('');
}
function open_() { mode('up'); $('#ov').classList.add('on'); }
function shut() { $('#ov').classList.remove('on'); authErr(''); }

function authErr(t) { const e = $('#aerr'); if (e) { e.textContent = t || ''; e.hidden = !t; } }
function authBusy(b) {
  ['#ob', '#osw', '#gbtn'].forEach(s => { const el = $(s); if (el) el.disabled = b; });
}

async function auth() {
  const email = $('#ae').value.trim(), pw = $('#ap').value, name = $('#an').value.trim();
  authErr('');
  if (!email) { authErr('Enter your email.'); return; }

  if (window.azAuth) {                                   // Firebase path
    if (!pw) { authErr('Enter your password.'); return; }
    authBusy(true);
    try {
      if (authMode === 'up') await window.azAuth.signUp(email, pw, name);
      else await window.azAuth.logIn(email, pw);
      // success: auth.js calls onFirebaseUser() below, which closes the modal
    } catch (e) {
      console.error('Auth error:', e.code || e);
      authErr(window.azAuth.friendly(e));
    } finally {
      authBusy(false);
    }
    return;
  }

  // Fallback: old local-only login (used until Firebase keys are added)
  startUser(email, name, null, { fresh: true, isNew: authMode === 'up' });
}

async function googleAuth() {
  authErr('');
  if (!window.azAuth) {
    authErr('Google sign-in needs Firebase. Add your Firebase keys in firebase.js first.');
    return;
  }
  authBusy(true);
  try {
    await window.azAuth.google();
  } catch (e) {
    console.error('Google auth error:', e.code || e);
    authErr(window.azAuth.friendly(e));
  } finally {
    authBusy(false);
  }
}

window.onFirebaseUser = function (fb, o = {}) {
  if (!fb) return;
  startUser(fb.email || (fb.uid + '@firebase.user'), fb.displayName, fb.photoURL, { ...o, fbUid: fb.uid });
};

/* If Firebase isn't configured, auth.js calls this so the old saved local
   session still restores. */
window.onAuthUnavailable = function () { legacyRestore(); };

/* Shared "user is now signed in" routine (Firebase and fallback both use it).
   opts.fresh = the user just pressed a sign-in button (vs. page reload)
   opts.isNew = brand-new account, so start the free-credit allowance */
function startUser(email, name, photoURL, opts = {}) {
  const p = LS.get('azcend_prof_' + email, {});
  user = {
    name: p.name || name || email.split('@')[0],
    email,
    fbUid: opts.fbUid || null,
    info: p.info,
    av: p.av || (photoURL ? { src: photoURL } : { i: 0 })
  };

  // Carry guest data over into the account (only right after pressing sign in)
  const guest = opts.fresh
    ? { ss: SS.slice(), ev: EV.slice(), pl: PL.slice(), meth: SMT.slice(BUILTIN_METHODS) }
    : null;

  SS = LS.get('azcend_hist_' + email, []);
  loadEV(); loadPL(); loadMeth();
  if (guest) {
    SS = SS.concat(guest.ss);
    guest.ev.forEach(x => EV.push({ ...x, id: uid++ })); LS.del('azcend_ev_guest');
    guest.pl.forEach(x => PL.push(x)); LS.del('azcend_places_guest'); savePL(); rPl();
    guest.meth.forEach(x => SMT.push(x)); LS.del('azcend_methods_guest'); saveMeth(); rMeth();
  }

  // New account: start (or restart) the free-credit allowance for this account.
  if (opts.isNew) {
    LS.set(usedKey(), 0);
    try { sessionStorage.removeItem('azcend_w'); } catch (e) { }
  }
  loadCredits();

  saveSS(); saveUser(); shut(); renderAv(); renderCal(); rStats(); refreshNotif();
  if (opts.fresh) {
    go('profile');
    if (opts.isNew) setTimeout(welcome, 400);            // show the free-plan welcome once
  }
}

/* Old local-only session restore (only used when Firebase isn't configured) */
function legacyRestore() {
  if (user) return;
  const email = LS.get('azcend_cur', null);
  if (!email) return;
  startUser(email, null, null, { fresh: false });
}
// If the Firebase module can't load at all (blocked CDN, opened as file://),
// fall back to the local session after a moment.
setTimeout(() => { if (!window.azAuth) legacyRestore(); }, 1500);

async function logout() {
  if (window.azAuth) { try { await window.azAuth.logOut(); } catch (e) { console.error(e); } }
  LS.del('azcend_cur');
  user = null; SS = [];
  loadEV(); loadPL(); loadMeth();
  loadCredits();
  renderAv(); renderCal(); rStats(); refreshNotif();
  go('home');
}

function rInfo() {
  if (profEditing && $('#pu')) return;
  const i = (user && user.info) || {};
  $('#pe').textContent = profEditing ? 'Save' : 'Edit';
  $('#pinfo').innerHTML = profEditing
    ? `<div class="row"><input id="pu" placeholder="University" value="${esc(i.u || '')}" style="flex:1;min-width:200px"><select id="py">${['Year 1', 'Year 2', 'Year 3', 'Year 4', 'Year 5+', 'Graduate'].map(y => `<option ${i.y === y ? 'selected' : ''}>${y}</option>`).join('')}</select><input id="ps" placeholder="Student ID" value="${esc(i.s || '')}"></div><div class="row"><input id="pb" placeholder="A short description about you" value="${esc(i.b || '')}" style="flex:1" maxlength="160"></div>`
    : `<div class="grid g3" style="gap:20px"><div><div class="muted">University</div><b>${esc(i.u || 'Not set')}</b></div><div><div class="muted">Year</div><b>${esc(i.y || 'Not set')}</b></div><div><div class="muted">Student ID</div><b>${i.s ? '•••• ' + esc(i.s.slice(-4)) : 'Not set'}</b></div></div><p style="margin-top:20px">${esc(i.b || 'Add a short description about yourself.')}</p>`;
}
function pedit() {
  if (!user) return;
  if (profEditing) {
    user.info = { u: $('#pu').value.trim(), y: $('#py').value, s: $('#ps').value.trim(), b: $('#pb').value.trim() };
    profEditing = false;
    saveUser();
  } else {
    profEditing = true;
  }
  rInfo();
}

/* persistence */
const evKey = () => 'azcend_ev_' + (user ? user.email : 'guest');
const plKey = () => 'azcend_places_' + (user ? user.email : 'guest');
const methKey = () => 'azcend_methods_' + (user ? user.email : 'guest');

function saveSS() { if (user) LS.set('azcend_hist_' + user.email, SS); }
function saveUser() {
  if (!user) return;
  LS.set('azcend_prof_' + user.email, { name: user.name, info: user.info, av: user.av });
  // Firebase handles its own session; only the local fallback needs this.
  if (!user.fbUid) LS.set('azcend_cur', user.email);
}
function loadEV() {
  EV.length = 0;
  LS.get(evKey(), []).forEach(e => EV.push(e));
  uid = EV.reduce((m, e) => Math.max(m, e.id + 1), 0);
  loadSY();   // school year settings + last timetable follow the signed-in user
}
function saveEV() { if (APP_READY) { LS.set(evKey(), EV); checkDue(); } }
function savePL() { if (APP_READY) LS.set(plKey(), PL); }
function loadPL() { PL.length = 0; LS.get(plKey(), []).forEach(p => PL.push(p)); rPl(); }

/* ---------------------------------------------------------------------
   10. NETWORKING
   --------------------------------------------------------------------- */
const THEMES = ['Social', 'Career', 'Sports', 'Arts', 'Wellness', 'Academic'];
const themeOpts = THEMES.map(t => `<option>${t}</option>`).join('');
$('#ft').innerHTML = '<option value="">All themes</option>' + themeOpts;
$('#nh').innerHTML = $('#kt').innerHTML = themeOpts;

const connected = new Set();
const dateOffset = n => fmt(addDays(new Date(), n));
const SAMPLE_EVENTS = {
  Gmail: [
    ['Welcome Week Mixer', 3, '18:00', 'Student Union Hall', 'Social', 'Student Union', 'Free'],
    ['Career Fair Prep Night', 6, '17:30', 'Library Room 204', 'Career', 'Career Centre', 'Free'],
    ['Intramural Volleyball Signup', 9, '12:00', 'Rec Centre', 'Sports', 'Campus Rec', '$10']
  ],
  Instagram: [
    ['Open Mic Night', 4, '19:30', 'Café Commons', 'Arts', 'Music Society', 'Free'],
    ['Sunrise Yoga on the Quad', 7, '08:00', 'Main Quad', 'Wellness', 'Wellness Club', 'Free'],
    ['Board Game Café', 11, '16:00', 'Residence Lounge', 'Social', 'Games Club', '$3']
  ]
};

function conn(s) {
  const btn = s === 'Gmail' ? $('#bg') : $('#bi');
  if (connected.has(s)) {
    connected.delete(s);
    for (let i = NE.length; i--;) if (NE[i].src === s && NE[i].sample) NE.splice(i, 1);
    btn.textContent = 'Connect ' + s;
    $('#cmsg').textContent = s + ' disconnected.';
  } else {
    connected.add(s);
    SAMPLE_EVENTS[s].forEach(a => NE.push({ id: nid++, title: a[0], date: dateOffset(a[1]), time: a[2], place: a[3], theme: a[4], comm: a[5], cost: a[6], src: s, sample: true }));
    btn.textContent = s + ' connected · Disconnect';
    $('#cmsg').textContent = s + ' linked. Showing sample events until your real feed syncs.';
  }
  rEv();
}

function rEv() {
  const q = $('#fs').value.toLowerCase(), theme = $('#ft').value;
  const list = NE
    .filter(e => (!theme || e.theme === theme) && (!q || (e.title + e.place + e.comm).toLowerCase().includes(q)))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  $('#evt').innerHTML = '<tr><th>Event</th><th>When</th><th>Where</th><th>Theme</th><th>Community</th><th>Cost</th><th>Source</th><th></th></tr>'
    + (list.length
      ? list.map(e => `<tr><td><b>${esc(e.title)}</b>${e.sample ? ' <span class="pill" style="margin:0;font-size:.65rem">sample</span>' : ''}</td><td>${shortDate(e.date)}${e.time ? ', ' + e.time : ''}</td><td>${esc(e.place || 'TBA')}</td><td><span class="pill y" style="margin:0">${esc(e.theme)}</span></td><td>${esc(e.comm || '-')}</td><td>${esc(e.cost || '-')}</td><td>${esc(e.src)}</td><td><button class="btn s" ${e.added ? 'disabled' : ''} onclick="toCal(${e.id})">${e.added ? 'Added' : 'Add to calendar'}</button></td></tr>`).join('')
      : '<tr><td colspan="8" class="muted" style="padding:28px 12px">No events yet. Connect Gmail or Instagram, or add one below.</td></tr>');
}
function toCal(i) {
  const e = NE.find(x => x.id === i);
  if (!e) return;
  e.added = true;
  EV.push({ id: uid++, title: e.title, type: 'goal', date: e.date, time: e.time });
  renderCal(); rEv();
}
function addNet() {
  const t = $('#nt').value.trim(), d = $('#nd').value;
  if (!t || !d) return;
  NE.push({ id: nid++, title: t, date: d, time: $('#nm').value, place: $('#np').value.trim(), theme: $('#nh').value, comm: $('#nc').value.trim(), cost: '', src: 'Manual' });
  $('#nt').value = '';
  rEv();
}
async function readNews() {
  const t = $('#pt').value.trim(), msg = $('#nmsg');
  if (!t) return;
  if (!hasAI()) { msg.textContent = 'Add your AI key in script.js to read newsletters. You can add events by hand for now.'; return; }
  if (!usePro()) return;
  msg.textContent = 'Reading…';
  try {
    const r = await callAI('Extract events as a JSON array of {title,date(YYYY-MM-DD),time(HH:MM),place,theme,comm,cost} from: ' + t);
    JSON.parse(unfence(r)).forEach(a => NE.push({ id: nid++, src: 'Newsletter', theme: 'Social', ...a }));
    msg.textContent = 'Events added.';
    rEv();
  } catch (e) {
    msg.textContent = 'Couldn’t read that one. Try again.';
  }
}

/* interests / find your crowd */
const INTERESTS = {
  Gaming: ['Games club or esports society', 'Join a casual game night'],
  Music: ['Music society or open mic', 'Go to one jam or concert'],
  Sports: ['Intramurals and rec leagues', 'Try a drop-in session'],
  Art: ['Art or film club', 'Attend a workshop'],
  Coding: ['Hackathons and coding clubs', 'Go to a beginner meeting'],
  Fitness: ['Run club or gym buddies', 'Join a group class'],
  Food: ['Cooking or potluck groups', 'Host a small dinner'],
  Volunteering: ['Service and charity clubs', 'Pick one shift to try'],
  Dance: ['Dance crew or social', 'Drop in on an open class'],
  Study: ['Study groups by course', 'Invite two classmates']
};
const picked = new Set();
const clubSearchUrl = k => 'https://www.google.com/search?q=' + enc(k + ' club ' + ((user && user.info && user.info.u) || 'university campus'));

function rInt() {
  $('#ints').innerHTML = Object.keys(INTERESTS).map(k => `<button class="btn ${picked.has(k) ? '' : 's'}" onclick="tg('${k}')">${k}</button>`).join('');
  $('#cr').innerHTML = [...picked].map(k => `<li class="it fp"><div><b>${k}</b><div class="muted">${INTERESTS[k][0]}. First step: ${INTERESTS[k][1]}.</div></div><div class="fa"><a class="xl" href="${clubSearchUrl(k)}" target="_blank" rel="noopener">Search on campus</a><button class="chip" onclick="stepCal('${k}',this)">Add first step to calendar</button></div></li>`).join('');
}
function tg(k) { picked.has(k) ? picked.delete(k) : picked.add(k); rInt(); }
function stepCal(k, b) {
  EV.push({ id: uid++, title: 'Try a ' + k.toLowerCase() + ' club or event', type: 'goal', date: fmt(addDays(new Date(), 3)), time: '17:00', rem: 60, loc: '', note: INTERESTS[k][1] });
  renderCal();
  b.textContent = 'Added to calendar';
}
async function planAI() {
  const out = $('#pla'), goal = $('#pgl').value.trim();
  out.hidden = false;
  if (!hasAI()) { out.textContent = 'Add your AI key in script.js to get a personal plan. Until then, pick interests above for ideas.'; return; }
  if (!usePro()) { out.hidden = true; return; }
  out.textContent = 'Thinking…';
  try {
    const u = user && user.info && user.info.u;
    out.textContent = await callAI(`A university student${u ? ' at ' + u : ''} wants to meet people. Interests: ${[...picked].join(', ') || 'not sure'}. Notes: ${goal || 'none'}. Give 3 specific, low-pressure ideas for where to meet people on campus this week, each with one icebreaker. Under 150 words.`);
  } catch (e) {
    out.textContent = 'Couldn’t reach the AI. Try again.';
  }
}

const ICEBREAKERS = [
  'What’s the best thing you’ve eaten on campus so far?',
  'Which class are you most (or least) excited about?',
  'What would you do with a free Saturday?',
  'What show or game are you into right now?',
  'What’s one thing you wish you’d known before move-in?',
  'Coffee, tea, or neither?'
];
function ice() {
  const out = $('#ib');
  out.hidden = false;
  out.textContent = ICEBREAKERS[Math.floor(Math.random() * ICEBREAKERS.length)];
}

/* communities */
function addCom() {
  const n = $('#kn').value.trim();
  if (!n) return;
  COM.push({ n, t: $('#kt').value, b: $('#kb').value.trim(), w: $('#kw').value.trim(), s: $('#ks').value.trim(), j: $('#kj').value.trim() });
  ['#kn', '#kb', '#kw', '#ks', '#kj'].forEach(x => $(x).value = '');
  rCom();
}
const invText = c => c.custom || (
  `You’re invited to join ${c.n}!\n\n`
  + (c.b ? c.b.replace(/\.?$/, '.') + '\n\n' : `A ${c.t.toLowerCase()} community for students who want to meet people and have fun.\n\n`)
  + (c.w ? 'When and where: ' + c.w + '\n' : '')
  + (c.s ? 'Follow us: ' + c.s + '\n' : '')
  + (c.j ? 'Join the group: ' + c.j + '\n' : '')
  + '\nCome say hi, bring a friend, and meet people who share your interests. Everyone is welcome, no experience needed.'
  + (user ? '\n\nHope to see you there,\n' + user.name : '')
);
function rCom() {
  $('#kl').innerHTML = COM.map((c, i) => `<li class="it" style="flex-direction:column;align-items:stretch;gap:10px"><div><b>${esc(c.n)}</b> <span class="pill" style="margin:0 0 0 6px">${esc(c.t)}</span><div class="muted">${esc(c.b || 'No description yet')}</div>${c.w ? `<div class="muted">${esc(c.w)}</div>` : ''}</div><div class="row" style="margin:0"><button class="chip" onclick="showInv(${i})">Create invite</button><button class="chip" onclick="inv(${i},this)">Copy invite</button><button class="chip" onclick="polishInv(${i})">Polish with AI</button><a class="xl" href="mailto:?subject=${enc('Join ' + c.n)}&body=${enc(invText(c))}">Email it</a></div><pre class="invbox" id="inv${i}" hidden></pre></li>`).join('');
}
function showInv(i) {
  const p = $('#inv' + i);
  p.textContent = invText(COM[i]);
  p.hidden = !p.hidden;
}
function inv(i, b) {
  try { navigator.clipboard.writeText(invText(COM[i])); } catch (e) { }
  b.textContent = 'Copied';
}
async function polishInv(i) {
  let p = $('#inv' + i);
  p.hidden = false;
  if (!hasAI()) { p.textContent = invText(COM[i]) + '\n\n(Add your AI key in script.js to polish the wording automatically.)'; return; }
  if (!usePro()) return;
  p.textContent = 'Polishing…';
  try {
    COM[i].custom = null;
    const t = await callAI('Rewrite this invitation so it is warm, concise and well worded. Keep every detail and link exactly as written. Return only the invitation text:\n\n' + invText(COM[i]));
    COM[i].custom = t;
    rCom(); // re-render, so grab the fresh element
    p = $('#inv' + i);
    p.hidden = false;
    p.textContent = t;
  } catch (e) {
    p.textContent = 'Couldn’t reach the AI. Try again.';
  }
}

/* club finder / study help */
let HELP = LS.get('azcend_help', []);
const saveHelp = () => LS.set('azcend_help', HELP);

function setFP(k) {
  seg('#fseg', [['club', 'Find a club'], ['help', 'Study help']], k, 'setFP');
  $('#fp-club').hidden = k !== 'club';
  $('#fp-help').hidden = k !== 'help';
}
function addHelp() {
  const c = $('#hc').value.trim();
  if (!c) return;
  HELP.unshift({ k: $('#hk').value, c, t: $('#htp').value.trim(), f: $('#hf').value, by: user ? user.name : 'You' });
  saveHelp();
  $('#hc').value = $('#htp').value = '';
  rHelp();
}
function rHelp() {
  $('#hl').innerHTML = HELP.map((h, i) => `<li class="it" style="flex-direction:column;align-items:stretch;gap:8px"><div><span class="pill" style="margin:0 8px 0 0">${h.k === 'I need help' ? 'Needs help' : 'Can help'}</span><b>${esc(h.c)}</b> · ${esc(h.f)}<div class="muted">${esc(h.t || 'No details')} · ${esc(h.by)}</div></div><div class="row" style="margin:0"><button class="chip" onclick="helpMsg(${i},this)">Copy message</button><button class="chip" onclick="helpCal(${i},this)">Add session to calendar</button><button class="chip" onclick="HELP.splice(${i},1);saveHelp();rHelp()">Remove</button></div></li>`).join('')
    || '<p class="muted">No posts yet. Be the first to ask or offer help.</p>';
}
function helpMsg(i, b) {
  const h = HELP[i];
  const msg = (h.k === 'I need help' ? 'Hi! I saw you need help with ' : 'Hi! I saw you can help with ')
    + h.c + (h.t ? ` (${h.t})` : '') + `. Want to set up a ${h.f.toLowerCase()} session this week?`;
  try { navigator.clipboard.writeText(msg); } catch (e) { }
  b.textContent = 'Copied';
}
function helpCal(i, b) {
  const h = HELP[i];
  EV.push({ id: uid++, title: h.f + ': ' + h.c, type: 'goal', date: fmt(addDays(new Date(), 2)), time: '18:00', rem: 60, loc: '', note: h.t });
  renderCal();
  b.textContent = 'Added to calendar';
}

/* scroll-in animation */
const io = new IntersectionObserver(entries => entries.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
}), { threshold: .15 });
$$('.rv').forEach(x => io.observe(x));

/* ---------------------------------------------------------------------
   11. MAP (MapTiler tiles + search, free OSRM routing)
   --------------------------------------------------------------------- */
const CATS = {
  Transit: ['bus stop', 'subway station', 'train station'],
  Groceries: ['supermarket', 'grocery store'],
  Pharmacy: ['pharmacy'],
  Library: ['library'],
  Gym: ['gym', 'fitness centre']
};
const CAT_KEYWORDS = {
  Transit: /\bbus\b|transit|train|subway|station|metro/i,
  Groceries: /grocer|supermarket|food store|market/i,
  Pharmacy: /pharm|drug|medicine/i,
  Library: /librar|study/i,
  Gym: /gym|fitness|workout/i
};
const MODES = [
  { k: 'walk', n: 'Walk', prof: 'foot', col: '#5a4580' },
  { k: 'bike', n: 'Bike', prof: 'bike', col: '#9477bd' },
  { k: 'car', n: 'Car', prof: 'car', col: '#3f2f5e' }
];
const MODE_ICONS = {
  walk: '<circle cx="12" cy="5" r="2"/><path d="M12 8v6l-3 6M12 14l3 6M8 11l4-2 4 2"/>',
  bike: '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-8h5l3 8M10 8l4 8M13 6h3"/>',
  car: '<path d="M4 15v-3l2-5h12l2 5v3zM4 15v3h3v-3M17 15v3h3v-3"/>',
  bus: '<rect x="5" y="4" width="14" height="13" rx="2"/><path d="M5 11h14M8 17v3M16 17v3"/>'
};

let MAP = null, me = null, meMk = null, selMk = null, tileLayer = null;
let mapType = 'map', found = [], cat = '', curP = null;
let searchResults = [], endpoints = [], routes = [], routeSel = null, routeId = 0, lastReq = 0;
const LY = {}, routeCache = {};

const say = t => { $('#mmsg').textContent = t; };
const NEED_KEY = what => say(`Add your MapTiler key in script.js (CONFIG.MAPTILER_KEY) to turn on ${what}.`);

function dist(a, b) {
  const R = 6371e3, rad = x => x * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const fd = m => m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km';
const fmin = s => {
  const m = Math.max(1, Math.round(s / 60));
  return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
};
const wlk = m => fmin(m / 1.3) + ' walk';
const icon = (c, z) => L.divIcon({ className: 'pinw', html: `<span class="pn ${c}"></span>`, iconSize: [z, z], iconAnchor: [z / 2, z / 2] });

function addTiles() {
  if (tileLayer) tileLayer.remove();
  const sat = mapType === 'sat';
  const url = `https://api.maptiler.com/maps/${sat ? 'hybrid' : 'streets-v2'}/{z}/{x}/{y}.${sat ? 'jpg' : 'png'}?key=${CONFIG.MAPTILER_KEY}`;
  tileLayer = hasMap()
    ? L.tileLayer(url, { tileSize: 512, zoomOffset: -1, minZoom: 1, maxZoom: 20, crossOrigin: true, attribution: '© MapTiler © OpenStreetMap contributors' })
    : L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' });
  tileLayer.addTo(MAP);
}
function setMT(t) {
  mapType = t;
  seg('#mseg', [['map', 'Map'], ['sat', 'Satellite']], t, 'setMT');
  if (MAP) addTiles();
}
function initMap() {
  if (!window.L) { say('The map library didn’t load. Check your connection.'); return false; }
  if (!MAP) {
    MAP = L.map('map').setView([20, 0], 2);
    addTiles();
    ['res', 'sv', 'rt'].forEach(k => LY[k] = L.layerGroup().addTo(MAP));
    MAP.on('click', onMapClick);
    drawSaved();
  }
  setTimeout(() => MAP.invalidateSize(), 60);
  return true;
}
function locate(cb) {
  if (!navigator.geolocation) { say('Location isn’t available in this browser.'); return; }
  say('Finding you…');
  navigator.geolocation.getCurrentPosition(p => {
    me = { lat: p.coords.latitude, lon: p.coords.longitude };
    say('Location found.');
    if (initMap()) {
      MAP.setView([me.lat, me.lon], 14);
      if (meMk) meMk.remove();
      meMk = L.marker([me.lat, me.lon], { icon: icon('me', 20), interactive: false }).addTo(MAP);
    }
    if (typeof cb === 'function') cb();
  }, () => say('Location is off. Allow it in your browser to see distances and directions.'),
  { enableHighAccuracy: true, timeout: 10000 });
}

/* MapTiler geocoding */
async function mtGeo(q, o = {}) {
  const p = new URLSearchParams({ key: CONFIG.MAPTILER_KEY, limit: o.limit || 5 });
  if (o.prox) p.set('proximity', o.prox.lon + ',' + o.prox.lat);
  if (o.types) p.set('types', o.types);
  const r = await fetch('https://api.maptiler.com/geocoding/' + enc(q) + '.json?' + p);
  if (!r.ok) throw new Error('geo');
  return (await r.json()).features || [];
}
async function mtRev(lat, lon) {
  const r = await fetch(`https://api.maptiler.com/geocoding/${lon},${lat}.json?key=${CONFIG.MAPTILER_KEY}&limit=1`);
  if (!r.ok) throw new Error('rev');
  const f = ((await r.json()).features || [])[0];
  return f ? f.place_name : null;
}
const toPoint = f => {
  const c = f.center || (f.geometry && f.geometry.coordinates) || [0, 0];
  return { n: f.text || (f.place_name || '').split(',')[0], a: f.place_name || '', lat: c[1], lon: c[0] };
};

async function nominatim(q, o = {}) {
  const p = new URLSearchParams({ format: 'jsonv2', q, limit: o.limit || 5 });
  if (o.prox) {                      // prefer (not require) results near the user / map
    const d = 0.6;
    p.set('viewbox', [o.prox.lon - d, o.prox.lat + d, o.prox.lon + d, o.prox.lat - d].join(','));
  }
  const r = await fetch('https://nominatim.openstreetmap.org/search?' + p);
  if (!r.ok) throw new Error('nominatim');
  return (await r.json()).map(x => ({
    n: x.name || (x.display_name || '').split(',')[0],
    a: x.display_name || '',
    lat: +x.lat,
    lon: +x.lon
  }));
}

async function geo(q, o = {}) {
  const variants = [q];
  const parts = q.split(',').map(s => s.trim()).filter(Boolean);
  if (parts.length > 2) variants.push(parts.slice(1).join(', '));
  for (const v of variants) {
    if (hasMap()) {
      try { const r = (await mtGeo(v, o)).map(toPoint); if (r.length) return r; } catch (e) { }
    }
    try { const r = await nominatim(v, o); if (r.length) return r; } catch (e) { }
  }
  return [];
}

async function mapSearch() {
  const q = $('#mq').value.trim();
  if (!q || !initMap()) return;
  const looksLikeAddress = /\d/.test(q) || q.includes(',') || q.split(/\s+/).length > 3;
  const c = !looksLikeAddress && Object.keys(CAT_KEYWORDS).find(k => CAT_KEYWORDS[k].test(q));
  if (c) return nearby(c);
  say('Searching…');
  try {
    const ctr = MAP.getCenter();
    searchResults = await geo(q, { prox: me || { lat: ctr.lat, lon: ctr.lng }, limit: 5 });
    say(searchResults.length ? '' : 'No match found. Try adding the street, city and postal code.');
    $('#sres').innerHTML = searchResults.map((p, i) => `<li class="it sr" onclick="pickSR(${i})"><div><b>${esc(p.n)}</b><div class="muted">${esc(p.a)}</div></div></li>`).join('');
  } catch (e) {
    say('Search failed. Check your connection and try again.');
  }
}
function pickSR(i) { $('#sres').innerHTML = ''; showPlace(searchResults[i]); }

function showPlace(p, keep, nofly) {
  curP = p;
  if (!initMap()) return;
  if (!keep) LY.res.clearLayers();
  if (selMk) selMk.remove();
  selMk = L.marker([p.lat, p.lon], { icon: icon('sel', 28) }).addTo(MAP);
  if (!nofly) MAP.flyTo([p.lat, p.lon], Math.max(MAP.getZoom(), 15));
  const d = me ? dist(me, p) : null;
  $('#minfo').innerHTML = `<div class="info"><b>${esc(p.n)}</b><div class="muted">${esc(p.a)}</div>${d != null ? `<div class="dist">${fd(d)} away · ${wlk(d)}</div>` : ''}<div class="row" style="margin:12px 0 0"><button class="btn" onclick="routeTo(curP)">Directions</button><button class="chip" onclick="saveCur()">Save place</button></div></div>`;
}
async function onMapClick(e) {
  const p = { n: 'Dropped pin', a: e.latlng.lat.toFixed(5) + ', ' + e.latlng.lng.toFixed(5), lat: e.latlng.lat, lon: e.latlng.lng };
  showPlace(p, true, true);
  if (!hasMap()) return;
  try {
    const a = await mtRev(p.lat, p.lon);
    if (a && curP === p) { p.a = a; p.n = a.split(',')[0]; showPlace(p, true, true); }
  } catch (x) { }
}
function saveCur() {
  if (!curP) return;
  PL.push({ n: curP.n, c: 'Other', a: curP.a, lat: curP.lat, lon: curP.lon });
  savePL(); rPl();
  say('Saved to My places.');
}

/* nearby places */
async function nearby(c) {
  if (!initMap()) return;
  if (!hasMap()) { NEED_KEY('nearby places'); return; }
  if (!me) return locate(() => nearby(c));
  cat = c;
  say('Searching nearby…');
  try {
    const seen = new Set();
    const batches = await Promise.all(CATS[c].map(q => mtGeo(q, { prox: me, types: 'poi', limit: 10 })));
    found = batches.flat().map(toPoint)
      .filter(p => { const k = p.n + '|' + p.lat.toFixed(4); if (seen.has(k)) return false; seen.add(k); return true; })
      .map(p => ({ ...p, d: dist(me, p) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 12);
    say('');
    drawFound();
    openRes();
  } catch (e) {
    say('Nearby search failed. Check your MapTiler key.');
  }
}
function drawFound() {
  LY.res.clearLayers();
  found.forEach(p => L.marker([p.lat, p.lon], { icon: icon('res', 22) })
    .addTo(LY.res)
    .bindTooltip(p.n, { direction: 'top', offset: [0, -10] })
    .on('click', () => showPlace(p, true, true)));
  if (found.length) {
    MAP.fitBounds(L.latLngBounds(found.map(p => [p.lat, p.lon]).concat([[me.lat, me.lon]])), { padding: [50, 50], maxZoom: 16 });
  }
}
function openRes() {
  const n = found.length;
  $('#rtt').textContent = n ? `${cat} near you · ${n} found` : 'Nothing found nearby';
  $('#rbd').innerHTML = n
    ? '<p class="muted" style="margin:10px 0 4px">Closest first. Want the list with distances and directions?</p><div class="row"><button class="btn" onclick="listRes()">Show list</button><button class="btn g" onclick="closeRes()">Just show on map</button></div>'
    : '<p class="muted" style="margin-top:10px">Try another category or move the map.</p>';
  $('#rov').classList.add('on');
}
function listRes() {
  $('#rbd').innerHTML = '<div class="rlist">' + found.map((p, i) => `<div class="ritem"><div><b>${esc(p.n)}</b><div class="muted">${esc(p.a)}</div></div><div class="rr"><div class="dist">${fd(p.d)}</div><div class="muted">${wlk(p.d)}</div><div class="row" style="margin:8px 0 0;gap:6px;justify-content:flex-end"><button class="chip" style="padding:4px 10px" onclick="goRes(${i})">Directions</button><button class="chip" style="padding:4px 10px" onclick="saveRes(${i})">Save</button></div></div></div>`).join('') + '</div>';
}
function goRes(i) { closeRes(); showPlace(found[i], true, true); routeTo(found[i]); }
function saveRes(i) {
  const p = found[i];
  PL.push({ n: p.n, c: 'Store', a: p.a, lat: p.lat, lon: p.lon });
  savePL(); rPl();
}
function closeRes() { $('#rov').classList.remove('on'); }

/* routing */
async function osrm(m, f, t) {
  const key = m.prof + '|' + [f.lat, f.lon, t.lat, t.lon].map(x => x.toFixed(5)).join(',');
  if (routeCache[key]) return routeCache[key];
  const wait = 1100 - (Date.now() - lastReq); // respect OSRM's 1 req/sec limit
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  lastReq = Date.now();
  const url = `${CONFIG.ROUTE_BASE}/routed-${m.prof}/route/v1/driving/${f.lon},${f.lat};${t.lon},${t.lat}?overview=full&geometries=geojson&steps=true`;
  const r = await fetch(url);
  if (!r.ok) throw new Error('route');
  const d = await r.json();
  if (d.code !== 'Ok' || !d.routes.length) throw new Error('none');
  const q = d.routes[0];
  return (routeCache[key] = { dur: q.duration, dist: q.distance, coords: q.geometry.coordinates, steps: q.legs[0].steps });
}

async function ensureCoords(p) {
  if (p.lat != null) return true;
  try {
    const q = (await geo(p.a, { prox: me || undefined, limit: 1 }))[0]
      || (await geo(p.n + ' ' + p.a, { prox: me || undefined, limit: 1 }))[0]; // retry with the name too
    if (!q) return false;
    p.lat = q.lat; p.lon = q.lon;
    savePL(); drawSaved();
    return true;
  } catch (e) { return false; }
}
function buildEP(to) {
  endpoints = [];
  if (me) endpoints.push({ n: 'My location', lat: me.lat, lon: me.lon });
  PL.filter(p => p.lat != null).forEach(p => endpoints.push(p));
  if (to && !endpoints.includes(to)) endpoints.push(to);
  const opts = endpoints.map((p, i) => `<option value="${i}">${esc(p.n)}</option>`).join('');
  $('#rfrom').innerHTML = opts;
  $('#rto').innerHTML = opts;
  $('#rfrom').value = 0;
  $('#rto').value = to ? endpoints.indexOf(to) : Math.min(1, endpoints.length - 1);
}
async function routeTo(p) {
  if (!p || !initMap()) return;
  if (!await ensureCoords(p)) { say('Couldn’t find that address on the map.'); return; }
  if (!me) { say('Finding your location for directions…'); return locate(() => routeTo(p)); }
  buildEP(p);
  $('#rpan').hidden = false;
  routeRun();
  $('#rpan').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function openPlanner() {
  if (!initMap()) return;
  buildEP(curP && curP.lat != null ? curP : null);
  if (endpoints.length < 2) { say('Save a place or allow location first, then plan a route.'); return; }
  $('#rpan').hidden = false;
  routeRun();
}
function closeRoute() { routeId++; $('#rpan').hidden = true; if (LY.rt) LY.rt.clearLayers(); }
function swapRoute() {
  const a = $('#rfrom').value;
  $('#rfrom').value = $('#rto').value;
  $('#rto').value = a;
  routeRun();
}
async function routeRun() {
  const f = endpoints[+$('#rfrom').value], t = endpoints[+$('#rto').value];
  LY.rt.clearLayers();
  $('#rsteps').innerHTML = '';
  if (!f || !t || f === t) {
    routes = [];
    $('#rmodes').innerHTML = '<li class="muted">Pick two different places.</li>';
    return;
  }
  const id = ++routeId;
  routes = []; routeSel = null;
  renderModes('Finding routes…');
  for (const m of MODES) {
    try {
      const r = await osrm(m, f, t);
      if (id !== routeId) return;
      routes.push({ k: m.k, n: m.n, col: m.col, ...r });
      renderModes('Finding routes…');
      if (routes.length === 1) pickMode(m.k);
    } catch (e) { if (id !== routeId) return; }
  }
  if (id !== routeId) return;
  const car = routes.find(r => r.k === 'car') || routes[routes.length - 1];
  if (car) routes.push({ k: 'bus', n: 'Bus (estimate)', col: '#7a5fa0', dur: car.dur * 1.6 + 600, dist: car.dist, est: true });
  renderModes(routes.length ? '' : 'No route found. Check your connection.');
  const best = routes.filter(r => !r.est).sort((a, b) => a.dur - b.dur)[0];
  if (best) pickMode(best.k);
}
function renderModes(msg) {
  const sorted = [...routes].sort((a, b) => a.dur - b.dur);
  $('#rmodes').innerHTML = sorted.map((r, i) => `<li class="rm${r.k === routeSel ? ' on' : ''}" onclick="pickMode('${r.k}')"><span class="ri"><svg viewBox="0 0 24 24" aria-hidden="true">${MODE_ICONS[r.k]}</svg></span><div><b>${r.n}</b>${i === 0 && sorted.length > 1 ? ' <span class="fast">Fastest</span>' : ''}<div class="muted">${fd(r.dist)}</div></div><div class="rt">${fmin(r.dur)}</div></li>`).join('')
    + (msg ? `<li class="muted" style="padding:8px 4px">${msg}</li>` : '');
}
function stepText(s) {
  const m = s.maneuver || {}, ty = m.type, md = m.modifier || '', on = s.name ? ' onto ' + s.name : '';
  if (ty === 'depart') return 'Head ' + (md || 'out') + (s.name ? ' on ' + s.name : '');
  if (ty === 'arrive') return 'Arrive at your destination';
  if (ty === 'roundabout' || ty === 'rotary') return 'Take the roundabout' + on;
  if (['turn', 'end of road', 'fork', 'on ramp', 'off ramp'].includes(ty)) return 'Turn ' + md + on;
  return 'Continue' + (md && md !== 'straight' ? ' ' + md : '') + on;
}
function pickMode(k) {
  const r = routes.find(x => x.k === k);
  if (!r) return;
  routeSel = k;
  renderModes();
  LY.rt.clearLayers();
  const f = endpoints[+$('#rfrom').value], t = endpoints[+$('#rto').value];
  if (r.est) {
    const link = `https://www.google.com/maps/dir/?api=1&origin=${f.lat},${f.lon}&destination=${t.lat},${t.lon}&travelmode=transit`;
    $('#rsteps').innerHTML = `<li class="muted">Bus time is an estimate from typical speeds. <a class="xl" href="${link}" target="_blank" rel="noopener">See live bus routes</a></li>`;
    return;
  }
  const ll = r.coords.map(c => [c[1], c[0]]);
  L.polyline(ll, { color: r.col, weight: 6, opacity: .9, dashArray: r.k === 'walk' ? '1 10' : null, lineCap: 'round' }).addTo(LY.rt);
  MAP.fitBounds(L.latLngBounds(ll), { padding: [50, 50] });
  $('#rsteps').innerHTML = r.steps.map(s => `<li>${esc(stepText(s))} <span class="muted">${fd(s.distance)}</span></li>`).join('');
}

/* saved places */
function drawSaved() {
  if (!MAP) return;
  LY.sv.clearLayers();
  PL.forEach(p => {
    if (p.lat != null) {
      L.marker([p.lat, p.lon], { icon: icon('sv', 26), title: p.n })
        .addTo(LY.sv)
        .bindTooltip(p.n, { direction: 'top', offset: [0, -12] })
        .on('click', () => routeTo(p));
    }
  });
}

async function addPl() {
  const n = $('#pnm').value.trim(), a = $('#pad').value.trim();
  if (!n || !a) { say('Enter a name and an address or building.'); return; }
  const p = { n, c: $('#pcat').value, a, lat: null, lon: null };
  PL.push(p);
  $('#pnm').value = $('#pad').value = '';
  say('Looking up that address…');
  try {
    const q = (await geo(a, { prox: me || undefined, limit: 1 }))[0]
      || (await geo(n + ' ' + a, { prox: me || undefined, limit: 1 }))[0];
    if (q) { p.lat = q.lat; p.lon = q.lon; }
  } catch (e) { }
  savePL(); rPl();
  say(p.lat == null
    ? 'Saved, but we couldn’t find it on the map. Add the street, city and postal code, or search it on the map and press “Save place”.'
    : 'Saved. Tap its pin on the map for directions.');
}
function showP(i) {
  const p = PL[i];
  initMap();
  ensureCoords(p).then(ok => ok ? showPlace(p) : say('Couldn’t find that address on the map. Try editing it with the full street, city and postal code.'));
}
function goHome() {
  const h = PL.find(p => p.c === 'Home') || PL.find(p => p.c === 'Dorm');
  if (h) routeTo(h);
}
function rPl() {
  const opts = PL.map((p, i) => `<option value="${i}">${esc(p.n)}</option>`).join('') || '<option value="">Save a place first</option>';
  ['#gfr', '#gto'].forEach(s => { const v = $(s).value; $(s).innerHTML = opts; if (v) $(s).value = v; });
  $('#pls').innerHTML = PL.map((p, i) => `<li class="it" style="flex-wrap:wrap"><div><b>${esc(p.n)}</b> <span class="pill" style="margin:0 0 0 6px">${esc(p.c)}</span><div class="muted">${esc(p.a)}</div></div><button class="chip" style="margin-left:auto;padding:5px 12px" onclick="routeTo(PL[${i}])">Directions</button><button class="chip" style="padding:5px 12px" onclick="showP(${i})">Show</button><button class="chip" style="padding:2px 8px" onclick="PL.splice(${i},1);savePL();rPl()" aria-label="Remove">×</button></li>`).join('')
    || '<p class="muted">No saved places yet.</p>';
  $('#gohome').hidden = !PL.some(p => p.c === 'Home' || p.c === 'Dorm');
  drawSaved();
  rLink();
}
function rLink() {
  const f = PL[+$('#gfr').value], t = PL[+$('#gto').value];
  $('#grt').href = f && t
    ? `https://www.google.com/maps/dir/?api=1&origin=${enc(f.a)}&destination=${enc(t.a)}&travelmode=walking`
    : '#';
}

/* between-classes reminder */
function rGap() {
  const today = fmt(new Date());
  $('#gcl').innerHTML = EV
    .filter(e => e.type === 'class' && e.time && e.date >= today)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .map(e => `<option value="${e.id}">${esc(e.title)} · ${e.date} ${e.time}</option>`)
    .join('') || '<option value="">Add a class on the calendar first</option>';
  rLink();
}
function gap() {
  const e = EV.find(x => x.id == $('#gcl').value);
  const walk = +$('#gwk').value || 10;
  const t = PL[+$('#gto').value];
  const msg = $('#gmsg');
  if (!e) { msg.textContent = 'Add a class with a time on your calendar first.'; return; }
  const [h, mi] = e.time.split(':').map(Number);
  const total = Math.max(0, h * 60 + mi - walk - 5);
  const hhmm = pad(Math.floor(total / 60)) + ':' + pad(total % 60);
  EV.push({ id: uid++, title: `Leave for ${t ? t.n : e.title} (${walk} min walk)`, type: 'goal', date: e.date, time: hhmm, rem: 0, loc: t ? t.a : '' });
  renderCal();
  msg.textContent = `Reminder added for ${hhmm} on ${e.date}. You’ll get an alert at that time while AZCEND is open.`;
}

/* ---------------------------------------------------------------------
   12. PLANS (free tries / Pro)
   --------------------------------------------------------------------- */
const FREE_TRIES = 5;
const usedKey = () => 'azcend_used' + (user ? '_' + user.email : '');
const planKey = () => 'azcend_plan' + (user ? '_' + user.email : '');
let plan = 'free';
let used = 0;
let billing = 'monthly';
const triesLeft = () => Math.max(0, FREE_TRIES - used);

/* Load this account's plan and credits (called on login, logout, page load). */
function loadCredits() {
  plan = LS.get(planKey(), 'free');
  used = LS.get(usedKey(), 0);
  updPlan();
}

function updPlan() { $('#planb').textContent = plan === 'pro' ? 'Pro' : 'Free · ' + triesLeft() + ' left'; }

function usePro() {
  if (plan === 'pro') return true;

  /* ---- START credit limit (un-comment to enable) ----
  if (used >= FREE_TRIES) {
    openPlans(`You’ve used all ${FREE_TRIES} free tries.`);   // payment trigger
    return false;
  }
  used++;
  LS.set(usedKey(), used);
  updPlan();
  ---- END credit limit ---- */

  return true;   // testing mode: always allowed
}
function setBill(b) {
  billing = b;
  seg('#pbill', [['monthly', 'Monthly'], ['yearly', 'Yearly · best value']], b, 'setBill');
  $('#pprice').innerHTML = b === 'monthly'
    ? CONFIG.PRICE_MONTHLY + '<small> / month</small>'
    : CONFIG.PRICE_YEARLY + '<small> / year</small>';
}
function openPlans(msg) {
  $('#pmsg').textContent = msg || (plan === 'pro' ? 'You’re on Pro.' : `You have ${triesLeft()} of ${FREE_TRIES} free tries left.`);
  $('#pnote').textContent = '';
  setBill(billing);
  $('#pov').classList.add('on');
}
function closePlans() { $('#pov').classList.remove('on'); }
function upgrade() {
  if (CONFIG.CHECKOUT_URL) {
    const sep = CONFIG.CHECKOUT_URL.includes('?') ? '&' : '?';
    // Stripe Payment Link so the payment can be matched to the account.
    let extra = '';
    if (user) {
      extra = '&prefilled_email=' + enc(user.email) + (user.fbUid ? '&client_reference_id=' + enc(user.fbUid) : '');
    }
    window.open(CONFIG.CHECKOUT_URL + sep + 'plan=' + billing + extra, '_blank', 'noopener');
  } else {
    $('#pnote').textContent = 'Checkout isn’t connected yet. Add your payment link in script.js (CONFIG.CHECKOUT_URL).';
  }
}
function welcome() {
  let seen = null;
  try { seen = sessionStorage.getItem('azcend_w'); } catch (e) { }
  if (seen || plan === 'pro') return;
  try { sessionStorage.setItem('azcend_w', '1'); } catch (e) { }
  $('#wtx').textContent = `You’re on the Free plan: ${triesLeft()} of ${FREE_TRIES} tries left for premium features. Study sessions, AI timetable import, AI meal ideas and newsletter reading each use one try.`;
  $('#wov').classList.add('on');
}

/* ---------------------------------------------------------------------
   13. NOTIFICATIONS + REMINDERS
   --------------------------------------------------------------------- */
const daysTo = e => Math.round((new Date(e.date + 'T00:00') - dayStart()) / 864e5);

function toast(title, body) {
  const d = document.createElement('div');
  d.className = 'toast';
  d.innerHTML = `<div><b>${esc(title)}</b><div class="muted">${esc(body)}</div></div><button aria-label="Dismiss">×</button>`;
  d.querySelector('button').onclick = () => d.remove();
  $('#toasts').appendChild(d);
  setTimeout(() => d.remove(), 14000);
  try { if ('Notification' in window && Notification.permission === 'granted') new Notification(title, { body }); } catch (e) { }
}
function dueList() {
  return EV.filter(e => e.type === 'assignment' || e.type === 'deadline')
    .map(e => ({ e, d: daysTo(e) }))
    .filter(x => x.d >= 0 && x.d <= 5)
    .sort((a, b) => a.d - b.d);
}

/* NOTIFICATIONS TAB*/

const READ_KEY = 'azcend_read';
const NOTIF_KIND = { assignment: 'Assignment', deadline: 'Exam or deadline', class: 'Class' };

function upcomingItems() {
  const now = new Date(), out = [];
  EV.forEach(e => {
    const d = daysTo(e);
    if (e.type === 'assignment' || e.type === 'deadline') {
      if (d >= 0 && d <= 5) out.push({ e, d });
    } else if (e.type === 'class') {
      if (d < 0 || d > 2) return;
      if (d === 0 && e.time && new Date(e.date + 'T' + e.time) < now) return;   // already started
      out.push({ e, d });
    }
  });
  out.forEach(x => { x.k = `${x.e.id}|${x.e.date}|${x.e.time || ''}`; x.kind = NOTIF_KIND[x.e.type]; });
  return out.sort((a, b) => (a.e.date + (a.e.time || '')).localeCompare(b.e.date + (b.e.time || '')));
}
function unreadItems() {
  const read = LS.get(READ_KEY, {});
  return upcomingItems().filter(x => !read[x.k]);
}
function notifWhen(x) {
  const day = x.d === 0 ? 'Today' : x.d === 1 ? 'Tomorrow' : 'In ' + x.d + ' days (' + shortDate(x.e.date) + ')';
  return day + (x.e.time && !x.e.all ? ' at ' + x.e.time : '');
}
function renderNotif() {
  const items = unreadItems();
  $('#nl').innerHTML = items.length
    ? items.map(x => `<li class="it"><span class="ev t-${x.e.type}" style="margin:0">${esc(x.kind)}</span><div style="flex:1"><b>${esc(x.e.title)}</b><div class="muted">${esc(notifWhen(x))}${x.e.loc ? ' · ' + esc(x.e.loc) : ''}</div></div><button class="chip" onclick="markRead('${x.k}')">Mark as read</button></li>`).join('')
    : '<p class="muted">You’re all caught up. This tab will reappear when something new is coming up.</p>';
  $('#nall').hidden = !items.length;
}
function markRead(k) {
  const read = LS.get(READ_KEY, {});
  read[k] = 1;
  LS.set(READ_KEY, read);
  refreshNotif();
}
function markAllRead() {
  const read = LS.get(READ_KEY, {});
  unreadItems().forEach(x => { read[x.k] = 1; });
  LS.set(READ_KEY, read);
  refreshNotif();
}
/* Re-draw the tab bar and (if open) the notifications list. */
function refreshNotif() {
  renderTabs();
  if (document.body.dataset.page === 'notifications') renderNotif();
}

function checkDue() {
  const due = dueList(), seen = LS.get('azcend_alerts', {});
  due.forEach(x => {
    if (![5, 3, 2].includes(x.d)) return;
    const k = `${x.e.id}|${x.e.date}|${x.d}`;
    if (seen[k]) return;
    seen[k] = 1;
    toast(`${x.e.type === 'deadline' ? 'Exam or deadline' : 'Assignment'} due in ${x.d} days`, x.e.title);
  });
  LS.set('azcend_alerts', seen);
  $('#bellc').textContent = due.length;
  $('#bellc').hidden = !due.length;
  if (!$('#bpan').hidden) rBell();
  refreshNotif();   
}
function rBell() {
  const due = dueList();
  $('#bl').innerHTML = due.length
    ? due.map(x => `<li class="it"><span><b>${esc(x.e.title)}</b><div class="muted">${x.e.type === 'deadline' ? 'Exam or deadline' : 'Assignment'}</div></span><small>${x.d === 0 ? 'Due today' : x.d === 1 ? 'Tomorrow' : 'In ' + x.d + ' days'}</small></li>`).join('')
    : '<p class="muted">Nothing due in the next 5 days.</p>';
  $('#bnb').hidden = !('Notification' in window) || Notification.permission === 'granted';
}
function toggleBell() { const p = $('#bpan'); p.hidden = !p.hidden; if (!p.hidden) rBell(); }
function askNotify() { try { Notification.requestPermission().then(() => rBell()); } catch (e) { } }

function tickRem() {
  const now = Date.now(), seen = LS.get('azcend_rem', {});
  EV.forEach(e => {
    if (e.all || !e.time) return;
    const m = remMins(e);
    if (m == null || m > 120) return;
    const start = new Date(e.date + 'T' + e.time).getTime();
    if (now >= start - m * 60000 && now < start + 60000) {
      const k = `${e.id}|${e.date}|${e.time}`;
      if (seen[k]) return;
      seen[k] = 1;
      toast(e.title, m > 0 ? `Starts in ${m} min` : e.title.startsWith('Leave') ? 'Time to leave' : 'Starting now');
    }
  });
  LS.set('azcend_rem', seen);
}

/* ---------------------------------------------------------------------
   14. STUDY METHODS + FOCUS SESSIONS
   --------------------------------------------------------------------- */
const SMT = [
  { n: 'Active recall', t: 'Test yourself, don’t reread', h: 'Self-test after each lecture', f: 20, b: 5,
    p: ['Close your notes. Write everything you remember about your topic.', 'Open your notes and mark what you missed.', 'Turn the gaps into questions and answer them without looking.'] },
  { n: 'Spaced repetition', t: 'Review a little, often', h: 'Review notes (spaced)', f: 20, b: 5,
    p: ['Review what you covered last time, without looking first.', 'Read today’s material actively. Highlight only the key ideas.', 'Write three questions to answer at your next review.'] },
  { n: 'Teach it back', t: 'Explain it in plain words', h: 'Explain one idea out loud', f: 20, b: 5,
    p: ['Pick one concept and explain it out loud with no notes.', 'Note where you stumbled or fell back on jargon.', 'Check your notes, then explain it again, simpler.'] }
];
const BUILTIN_METHODS = SMT.length;

let ses = null, CUR = null;
const PEN = 15; // seconds added per time you leave the page
const LOCK = 'main,nav,footer,.cbtn,.cpan';

function saveMeth() { if (APP_READY) LS.set(methKey(), SMT.slice(BUILTIN_METHODS)); }
function loadMeth() {
  SMT.length = BUILTIN_METHODS;
  LS.get(methKey(), []).forEach(m => SMT.push(m));
  rMeth();
}
const minOpts = (a, sel) => a.map(v => `<option value="${v}"${v === sel ? ' selected' : ''}>${v} min</option>`).join('');

function rMeth() {
  $('#mlist').innerHTML = SMT.map((m, i) => `<details class="mm" name="meth"><summary><span class="mn">${esc(m.n)}</span><span class="ms2">${esc(m.t || 'Your own method')}</span><i class="pm"></i></summary><div class="mb"><ul class="mstep">${m.p.map(x => `<li>${esc(x)}</li>`).join('')}</ul><div class="mact"><button class="btn" onclick="openSess(${i})">Start session</button>${i === 1 ? '<button class="btn g" onclick="document.querySelector(\'#rt\').scrollIntoView({behavior:\'smooth\',block:\'center\'})">Open scheduler</button>' : ''}${m.custom ? `<button class="btn g" onclick="delMeth(${i})">Delete</button>` : ''}</div></div></details>`).join('')
    + `<details class="mm mnew" name="meth" id="mnew"><summary><span class="mplus" aria-hidden="true">+</span><span class="mn">Create your own method</span><span class="ms2">Build a routine that fits you</span><i class="pm"></i></summary><div class="mb"><div class="row" style="margin:0"><input id="mnn" placeholder="Method name (e.g. Flashcard sprint)" style="flex:1;min-width:200px"><input id="mnt" placeholder="Short tagline (optional)" style="flex:1;min-width:200px"></div><textarea id="mns" rows="4" placeholder="Your steps, one per line&#10;Write 10 flashcards&#10;Quiz yourself without notes&#10;Redo the ones you missed"></textarea><div class="row" style="margin:0"><label class="muted" for="mnf">Focus</label><select id="mnf">${minOpts([10, 15, 20, 25, 30, 45], 20)}</select><label class="muted" for="mnb">Rest</label><select id="mnb">${minOpts([3, 5, 10], 5)}</select><button class="btn" onclick="addMeth()">Save method</button></div><p class="muted" id="mnmsg"></p></div></details>`;
  }
function addMeth() {
  const n = $('#mnn').value.trim();
  const steps = $('#mns').value.split('\n').map(x => x.trim()).filter(Boolean);
  if (!n || !steps.length) { $('#mnmsg').textContent = 'Add a name and at least one step.'; return; }
  SMT.push({ n, t: $('#mnt').value.trim() || 'Your own method', h: n + ' session', p: steps.slice(0, 8), f: +$('#mnf').value, b: +$('#mnb').value, custom: 1 });
  saveMeth(); rMeth();
  const d = $$('#mlist .mm');
  d[d.length - 2].open = true; // open the method just added
}
function delMeth(i) {
  if (SMT[i] && SMT[i].custom) { SMT.splice(i, 1); saveMeth(); rMeth(); }
}

/* time formatting */
const fm = x => {
  x = Math.round(x);
  const h = Math.floor(x / 3600), m = Math.floor(x % 3600 / 60), s = x % 60;
  return h ? `${h} h ${m} min` : m ? `${m} min${s ? ' ' + s + ' s' : ''}` : s + ' s';
};
const hms = x => pad(Math.floor(x / 60)) + ':' + pad(Math.floor(x % 60));

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 660;
    g.gain.setValueAtTime(.001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(.15, ctx.currentTime + .05);
    g.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + .7);
    o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + .7);
  } catch (e) { }
}

function openSess(i) {
  $('#sfo').value = SMT[i].f || 20;
  $('#sre').value = SMT[i].b || 5;
  $('#sm').textContent = SMT[i].n;
  $('#sst').dataset.i = i;
  const r = i === 1 ? R.find(x => !x.done) : null;
  $('#stp').value = r ? r.t : '';
  $('#sov').classList.add('on');
  setTimeout(() => $('#stp').focus(), 30);
}
function startSess() {
  if (!usePro()) { $('#sov').classList.remove('on'); return; }
  const i = +$('#sst').dataset.i, now = Date.now();
  const f = +$('#sfo').value * 60, b = +$('#sre').value * 60, n = +$('#sro').value;
  $('#sov').classList.remove('on');
  ses = { i, topic: $('#stp').value.trim(), f, b, n, r: 1, phase: 'focus', left: 0, fs: 0, rs: 0, away: null, added: 0, last: now, end: now + f * 1000 };
  $$(LOCK).forEach(e => e.inert = true);
  document.body.style.overflow = 'hidden';
  $('#cpan').hidden = true;
  $('#fov').hidden = false;
  drawF();
  ses.iv = setInterval(tick, 250);
  beep();
  try { const d = document.documentElement; if (d.requestFullscreen) d.requestFullscreen().catch(() => { }); } catch (e) { }
}
function tick() {
  if (!ses) return;
  const now = Date.now();
  if (ses.away != null) { ses.last = now; return; }
  const dt = (now - ses.last) / 1000;
  ses.last = now;
  ses[ses.phase === 'focus' ? 'fs' : 'rs'] += dt;
  const rem = Math.max(0, Math.ceil((ses.end - now) / 1000));
  if (rem <= 0) return nextPhase();
  updF(rem);
}
function nextPhase() {
  if (ses.phase === 'focus') {
    if (ses.r >= ses.n) return finish();
    ses.phase = 'rest';
    ses.end = Date.now() + ses.b * 1000;
  } else {
    ses.r++;
    ses.phase = 'focus';
    ses.end = Date.now() + ses.f * 1000;
  }
  ses.last = Date.now();
  beep();
  drawF();
}
function drawF() {
  const m = SMT[ses.i], foc = ses.phase === 'focus', done = foc ? ses.r - 1 : ses.r;
  $('#fin').innerHTML = `<div class="fl-top"><span class="yr">${m.n}</span>${ses.topic ? `<span class="muted">${esc(ses.topic)}</span>` : ''}</div><div class="fl-ph">${foc ? 'Focus' : 'Brain rest'}</div><div class="fl-t" id="flt">00:00</div><div class="fl-bar"><i id="flb"></i></div><div class="fl-el" id="fle"></div><p class="fl-g" id="flg"></p><div class="fl-warn" id="flw" hidden></div><div class="fl-dots" aria-label="Round ${ses.r} of ${ses.n}">${Array.from({ length: ses.n }, (_, k) => `<i class="${k < done ? 'd' : (foc && k === done ? 'c' : '')}"></i>`).join('')}</div><button class="fl-end" onclick="endEarly(this)">End session</button>`;
  updF(Math.max(0, Math.ceil((ses.end - Date.now()) / 1000)));
}
function updF(rem) {
  const foc = ses.phase === 'focus', total = foc ? ses.f : ses.b;
  const steps = SMT[ses.i].p;
  const k = Math.min(steps.length - 1, Math.floor(steps.length * (total - rem) / total));
  const clock = pad(Math.floor(rem / 60)) + ':' + pad(rem % 60);
  $('#flt').textContent = clock;
  $('#fle').textContent = foc ? 'Studied so far ' + hms(ses.fs) + (ses.added ? ` · ${Math.round(ses.added)} s added` : '') : '';
  $('#flb').style.width = (100 * (total - rem) / total) + '%';
  document.title = clock + ' · AZCEND';
  $('#flg').innerHTML = foc
    ? `<b>Step ${k + 1} of ${steps.length}</b><br>${esc(steps[k])}`
    : 'Look away from the screen. Stretch, breathe and drink some water.';
}
function endEarly(b) {
  if (b.dataset.c) { finish(true); return; }
  b.dataset.c = 1;
  b.textContent = 'Click again to end and save';
  setTimeout(() => { b.dataset.c = ''; b.textContent = 'End session'; }, 3000);
}
function closeF() {
  try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) { }
  $('#fov').hidden = true;
  $$(LOCK).forEach(e => e.inert = false);
  document.body.style.overflow = '';
  document.title = 'AZCEND | Transition Smart. Step Forward.';
}
function finish(early) {
  const s = ses;
  clearInterval(s.iv);
  ses = null;
  if (early && s.fs < 10) { closeF(); return; }
  CUR = {
    ts: Date.now(), m: s.i, mn: SMT[s.i].n, topic: s.topic,
    focus: Math.round(s.fs), rest: Math.round(s.rs),
    rounds: early ? (s.phase === 'focus' ? s.r - 1 : s.r) : s.n,
    planned: s.n, left: s.left, added: Math.round(s.added), early: !!early
  };
  beep();
  const kpis = [
    ['Focused', fm(CUR.focus)], ['Rest', fm(CUR.rest)], ['Rounds', `${CUR.rounds} of ${CUR.planned}`],
    ['Left the page', CUR.left + (CUR.left === 1 ? ' time' : ' times')], ['Time added', fm(CUR.added)]
  ];
  $('#fin').innerHTML = `<div class="fl-ph">${early ? 'Session ended' : 'Session complete'}</div><h2 style="font-size:2rem;margin-top:8px">${esc(CUR.mn)}${CUR.topic ? ' · ' + esc(CUR.topic) : ''}</h2><div class="kpis" style="margin:28px 0 12px;width:100%">${kpis.map(k => `<div class="kpi"><div class="muted">${k[0]}</div><b>${k[1]}</b></div>`).join('')}</div><p class="muted">${CUR.left ? 'Try silencing notifications next time.' : 'No distractions. Steady work.'}</p><p style="margin-top:24px"><b>How focused did you feel?</b></p><div class="fl-rate">${[1, 2, 3, 4, 5].map(n => `<button onclick="rate(${n})">${n}</button>`).join('')}</div><button class="btn" style="margin-top:28px;padding:14px 38px" onclick="doneSum()">Done</button>`;
}
function rate(n) {
  CUR.rating = n;
  $$('.fl-rate button').forEach((b, i) => b.classList.toggle('on', i < n));
}
function logHabit(i) {
  const name = SMT[i].h;
  let x = H.find(y => y.n === name);
  if (!x) { x = { n: name, d: Array(7).fill(false) }; H.push(x); }
  x.d[monIndex(new Date())] = true;
  renderHab();
}
function doneSum() {
  SS.push(CUR);
  saveSS();
  logHabit(CUR.m);
  closeF();
  rStats();
}

/* focus-loss detection */
function leave() {
  if (ses && ses.phase === 'focus' && ses.away == null) { ses.away = Date.now(); ses.left++; }
}
function back() {
  if (!ses || ses.away == null) return;
  const gone = Date.now() - ses.away, add = gone + PEN * 1000;
  ses.away = null;
  ses.last = Date.now();
  ses.end += add;
  ses.added += add / 1000;
  const w = $('#flw');
  if (w) {
    w.textContent = `You left the page for ${Math.round(gone / 1000)} s. ${Math.round(add / 1000)} s added to your focus time.`;
    w.hidden = false;
    clearTimeout(ses.wt);
    ses.wt = setTimeout(() => { w.hidden = true; }, 7000);
  }
  updF(Math.max(0, Math.ceil((ses.end - Date.now()) / 1000)));
}
document.addEventListener('visibilitychange', () => document.hidden ? leave() : back());
addEventListener('blur', leave);
addEventListener('focus', back);
addEventListener('beforeunload', e => { if (ses) { e.preventDefault(); e.returnValue = ''; } });

/* ---------------------------------------------------------------------
   15. STATS
   --------------------------------------------------------------------- */
const dkey = x => fmt(new Date(x));

function streakInfo() {
  const byDay = {};
  SS.forEach(x => { const k = dkey(x.ts); byDay[k] = (byDay[k] || 0) + x.focus; });

  let best = 0, run = 0, prev = null;
  Object.keys(byDay).sort().forEach(k => {
    const d = new Date(k + 'T00:00');
    run = prev && Math.round((d - prev) / 864e5) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  });

  const c = dayStart();
  if (!byDay[fmt(c)]) c.setDate(c.getDate() - 1);
  let current = 0;
  while (byDay[fmt(c)]) { current++; c.setDate(c.getDate() - 1); }
  return { m: byDay, cur: current, best, days: Object.keys(byDay).length };
}
function rStreak() {
  const t = streakInfo();
  $('#sn').textContent = t.cur;
  $('#flame').classList.toggle('off', !t.cur);
  return t;
}
function wkSums(n) {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - monIndex(now));
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const a = addDays(monday, -7 * i), b = addDays(a, 7);
    out.push({ d: a, v: SS.filter(x => x.ts >= a.getTime() && x.ts < b.getTime()).reduce((q, x) => q + x.focus, 0) });
  }
  return out;
}
function drawGrow() {
  const W = 340, Ht = 170, p = 28;
  const w = wkSums(8), mx = Math.max(600, ...w.map(x => x.v));
  const X = i => p + i * (W - 2 * p) / 7;
  const Y = v => Ht - 26 - (v / mx) * (Ht - 56);
  const pts = w.map((x, i) => [X(i), Y(x.v)]);
  const line = pts.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' ');
  const area = `${line} L${X(7)} ${Ht - 26} L${X(0)} ${Ht - 26} Z`;
  $('#grow').innerHTML = `<svg viewBox="0 0 ${W} ${Ht}" width="100%" role="img" aria-label="Weekly focus time"><defs><linearGradient id="gg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7a5fa0" stop-opacity=".35"/><stop offset="1" stop-color="#7a5fa0" stop-opacity="0"/></linearGradient></defs>${
    [0, .5, 1].map(f => `<line x1="${p}" x2="${W - p}" y1="${Y(mx * f)}" y2="${Y(mx * f)}" stroke="#e3dae9"/>`).join('')
  }<path d="${area}" fill="url(#gg)"/><path d="${line}" fill="none" stroke="#5a4580" stroke-width="2"/>${
    pts.map((q, i) => `<circle cx="${q[0]}" cy="${q[1]}" r="3.5" fill="#5a4580"><title>${fm(w[i].v)}</title></circle>`).join('')
  }${
    w.map((x, i) => `<text x="${X(i)}" y="${Ht - 8}" text-anchor="middle">${x.d.getMonth() + 1}/${x.d.getDate()}</text>`).join('')
  }<text x="${p}" y="14">${fm(mx)}</text></svg>`;
}
function scores() {
  const n = SS.length;
  if (!n) return [0, 0, 0, 0, 0, 0];
  const total = SS.reduce((t, x) => t + x.focus, 0);
  const days = new Set(SS.filter(x => Date.now() - x.ts < 14 * 864e5).map(x => dkey(x.ts))).size;
  const rated = SS.filter(x => x.rating);
  const avgRating = rated.length ? rated.reduce((t, x) => t + x.rating, 0) / rated.length : 0;
  const avgLeft = SS.reduce((t, x) => t + x.left, 0) / n;
  return [
    Math.min(100, total / 360),
    Math.min(100, days * 10),
    Math.min(100, total / n / 18),
    avgRating * 20,
    Math.min(100, new Set(SS.map(x => x.mn || x.m)).size / 3 * 100),
    Math.max(0, 100 - avgLeft * 25)
  ];
}
function drawRadar() {
  const labels = ['Focus time', 'Consistency', 'Session length', 'Focus rating', 'Variety', 'Low distraction'];
  const sc = scores(), cx = 150, cy = 118, Rr = 82;
  const pt = (i, f) => { const a = -Math.PI / 2 + i * Math.PI / 3; return [cx + Math.cos(a) * Rr * f, cy + Math.sin(a) * Rr * f]; };
  const ring = f => labels.map((_, i) => pt(i, f).map(v => v.toFixed(1)).join(',')).join(' ');
  $('#radar').innerHTML = `<svg viewBox="-45 0 390 240" width="100%" role="img" aria-label="Skill profile">${
    [.25, .5, .75, 1].map(f => `<polygon points="${ring(f)}" fill="none" stroke="#e3dae9"/>`).join('')
  }${
    labels.map((_, i) => { const q = pt(i, 1); return `<line x1="${cx}" y1="${cy}" x2="${q[0].toFixed(1)}" y2="${q[1].toFixed(1)}" stroke="#e3dae9"/>`; }).join('')
  }<polygon points="${sc.map((v, i) => pt(i, Math.max(.04, v / 100)).map(x => x.toFixed(1)).join(',')).join(' ')}" fill="rgba(122,95,160,.18)" stroke="#5a4580" stroke-width="2"/>${
    labels.map((t, i) => {
      const q = pt(i, 1.2), anchor = q[0] < cx - 4 ? 'end' : q[0] > cx + 4 ? 'start' : 'middle';
      return `<text x="${q[0].toFixed(1)}" y="${(q[1] + 3).toFixed(1)}" text-anchor="${anchor}">${t}</text>`;
    }).join('')
  }</svg>`;
}
function rStats() {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - monIndex(now));
  const wk = Array(7).fill(0), ratings = [];
  let total = 0;
  SS.forEach(x => {
    total += x.focus;
    const d = new Date(x.ts);
    if (d >= monday) wk[monIndex(d)] += x.focus;
    if (x.rating) ratings.push(x.rating);
  });
  const mx = Math.max(1, ...wk);
  const weekTotal = wk.reduce((a, b) => a + b, 0);
  const avg = ratings.length ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1) + ' / 5' : '–';
  const st = rStreak();

  $('#kpis').innerHTML = [
    ['Sessions', SS.length], ['Total focus', fm(total)], ['This week', fm(weekTotal)],
    ['Avg focus', avg], ['Streak', st.cur + (st.cur === 1 ? ' day' : ' days')]
  ].map(k => `<div class="kpi"><div class="muted">${k[0]}</div><b>${k[1]}</b></div>`).join('');

  $('#wkb').innerHTML = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
    .map((d, i) => `<div class="wb"><i style="height:${Math.max(4, Math.round(wk[i] / mx * 100))}px" title="${fm(wk[i])}"></i><span>${d}</span></div>`).join('');

  $('#srec').innerHTML = SS.slice(-5).reverse().map(x => `<li class="it"><span><b>${esc(x.mn || (SMT[x.m] || {}).n || 'Study session')}</b>${x.topic ? ' · ' + esc(x.topic) : ''}</span><small>${new Date(x.ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}<br>${fm(x.focus)}${x.rating ? ' · ' + x.rating + '/5' : ''}</small></li>`).join('')
    || '<p class="muted">Your sessions will show up here after you finish one.</p>';

  drawGrow();
  drawRadar();
  $('#snote').textContent = user ? 'History saved to your account' : 'Log in to save your history';
}

/* ---------------------------------------------------------------------
   16. INTRO VIDEO
   --------------------------------------------------------------------- */
function playVid() {
  const u = CONFIG.VIDEO_URL, box = $('#vbox');
  if (!u) { $('#vcap').textContent = 'Add your video link in script.js (CONFIG.VIDEO_URL).'; return; }
  const y = u.match(/(?:youtu\.be\/|v=)([\w-]{11})/);
  box.innerHTML = y
    ? `<iframe src="https://www.youtube.com/embed/${y[1]}?autoplay=1" title="AZCEND walkthrough" allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe>`
    : `<video src="${esc(u)}" controls autoplay></video>`;
  box.onclick = null;
}

/* ---------------------------------------------------------------------
   17. ASSISTANT CHAT
   --------------------------------------------------------------------- */
const SYS = 'You are the AZCEND assistant inside a website that helps students move from high school to university. Sections: Home, Transition (calendar where clicking a day opens a small add-event window, timetable image upload, meal ideas, grocery list), Self reliance (review scheduler, pre-reading checklist, habit tracker, create-your-own study methods), Networking (connect Gmail or Instagram for events, find your crowd, start a community), Map (search, nearby places, saved places with walk/bike/car/bus directions, between-classes reminders), Notifications (appears when assignments, exams or classes are coming up), Profile (student info, picture, shortcuts). Answer briefly, under 80 words, and say where to click.';
const FAQ = [
  [/direction|route|bus|bike|bicycle|car |walk|go home|how long/i, 'Open Map and tap a saved pin, or press Directions on any place. You’ll see walk, bike, car and bus times with the fastest at the top, plus step-by-step directions.'],
  [/own method|custom|create.*method|my method/i, 'On Self reliance, open Create your own method at the bottom of the study methods list. Name it, add your steps one per line, and start a session with it.'],
  [/timetable|import|upload/i, 'On Transition, drop a photo of your timetable into the upload box. With your AI key added, it reads the classes and adds them to weekdays with reminders.'],
  [/notif|alert|due soon/i, 'A Notifications tab appears in the top bar when an assignment, exam or class is coming up. Open it to see what is due, then mark items as read and the tab goes away.'],
  [/calendar|event|schedule|remind/i, 'Open Transition and click any day on the calendar. A small window lets you add a title, time, location and reminder. You can also drag events to another day.'],
  [/map|near|grocer|store|coffee|distance/i, 'Open Map and type something like “grocery store”. You’ll be asked if you want a list with distances and walking times. You can also search an address.'],
  [/meal|food|cook|recipe/i, 'On Transition, scroll to Meals. Enter the ingredients you have and a cuisine, then press Get ideas. Add items to your grocery list on the right.'],
  [/study|review|habit|reading|exam/i, 'Open Self reliance. Add an exam date to get spaced reviews, tick off pre-readings per class, and track your weekly habits.'],
  [/club|communit|friend|network/i, 'Open Networking. Connect Gmail or Instagram to see upcoming events, find clubs that match your interests, or start your own community.'],
  [/profile|picture|photo|login|log in|sign/i, 'Click the circle at the top right. Sign up or log in (email or Google), then add your university, year, a photo and your shortcuts.']
];
const SUGGESTIONS = ['How do I add an event?', 'How do I find nearby stores?', 'How do I import my timetable?'];

function cadd(role, t) {
  CH.push({ role, t });
  $('#cms').innerHTML = CH.map(m => `<div class="cm ${m.role}">${esc(m.t)}</div>`).join('');
  $('#cms').scrollTop = 1e9;
}
function chat() {
  const p = $('#cpan');
  p.hidden = !p.hidden;
  if (p.hidden) return;
  if (!CH.length) {
    cadd('a', 'Hi! I can help you find your way around AZCEND. What do you need?');
    $('#csg').innerHTML = SUGGESTIONS.map(q => `<button class="chip" onclick="csend('${q}')">${q}</button>`).join('');
  }
  $('#cq').focus();
}
async function csend(q) {
  const input = $('#cq'), text = (q || input.value).trim();
  if (!text) return;
  input.value = '';
  $('#csg').innerHTML = '';
  cadd('u', text);

  if (!hasAI()) {
    const f = FAQ.find(x => x[0].test(text));
    cadd('a', f ? f[1] : 'I can answer questions about using AZCEND. Add your AI key in script.js and I can help with anything else too.');
    return;
  }

  cadd('a', '…');
  try {
    const history = CH.filter(m => m.t !== '…').slice(-10)
      .map(m => ({ role: m.role === 'u' ? 'user' : 'assistant', content: m.t }));
    while (history.length && history[0].role !== 'user') history.shift();
    const reply = await callAI(null, { system: SYS, history });
    CH.pop();
    cadd('a', reply);
  } catch (e) {
    CH.pop();
    cadd('a', 'Sorry, I couldn’t reach the assistant. Try again.');
    console.log(e);
  }
}

/* ---------------------------------------------------------------------
   18. KEYBOARD, SWIPE NAVIGATION, QUICK LINKS
   --------------------------------------------------------------------- */
addEventListener('keydown', e => {
  if (e.key === 'Escape' && !ses) {
    closeEv(); shut(); closeRes(); closePlans();
    $('#sov').classList.remove('on');
    $('#wov').classList.remove('on');
  }
});

const curId = () => document.querySelector('.page.on').id.slice(2);
function swipe(d) {
  if (ses) return;
  const order = ['home', 'transition', 'self', 'net', 'map'].concat(user ? ['profile'] : []);
  const at = order.indexOf(curId());
  if (at < 0) return;                       // e.g. on the Notifications page: no swipe paging
  const i = at + d;
  if (i >= 0 && i < order.length) go(order[i]);
}
const NOSWIPE = '.rail,input,select,textarea,.ht,.ov,.cpan';
let tx = 0, ty = 0, touchOk = true, wheelCool = false;
addEventListener('touchstart', e => {
  touchOk = !e.target.closest(NOSWIPE);
  tx = e.changedTouches[0].clientX;
  ty = e.changedTouches[0].clientY;
}, { passive: true });
addEventListener('touchend', e => {
  if (!touchOk) return;
  const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
  if (Math.abs(dx) > 70 && Math.abs(dx) > 1.6 * Math.abs(dy)) swipe(dx < 0 ? 1 : -1);
}, { passive: true });
addEventListener('wheel', e => {
  if (wheelCool || e.target.closest(NOSWIPE)) return;
  if (Math.abs(e.deltaX) > 50 && Math.abs(e.deltaX) > 2 * Math.abs(e.deltaY)) {
    wheelCool = true;
    swipe(e.deltaX > 0 ? 1 : -1);
    setTimeout(() => wheelCool = false, 700);
  }
}, { passive: true });

const LK = [
  ['Google Calendar', 'https://calendar.google.com'],
  ['Outlook', 'https://outlook.office.com'],
  ['Google Drive', 'https://drive.google.com'],
  ['Discord', 'https://discord.com'],
  ['Instagram', 'https://instagram.com']
];
function renderLinks() {
  $('#links').innerHTML = LK.map((l, i) => `<span class="chip"><a href="${esc(l[1])}" target="_blank" rel="noopener">${esc(l[0])}</a><button onclick="LK.splice(${i},1);renderLinks()" aria-label="Remove ${esc(l[0])}">×</button></span>`).join('');
}
function addLink() {
  const n = $('#ln').value.trim();
  let u = $('#lu').value.trim();
  if (!n || !u) return;
  if (!/^https?:\/\//.test(u)) u = 'https://' + u;
  LK.push([n, u]);
  $('#ln').value = $('#lu').value = '';
  renderLinks();
}

/* ---------------------------------------------------------------------
   INIT
   --------------------------------------------------------------------- */
go('home');
rAdv();
setMd('cook');
setFP('club');
setMT('map');
$('#mchips').innerHTML = Object.keys(CATS).map(c => `<button class="btn s" onclick="nearby('${c}')">${c}</button>`).join('');

loadEV();
APP_READY = true; // allow saving only after the first load
loadPL();
loadMeth();
loadCredits();

renderAv();
renderCal();
renderRev();
renderCk();
renderHab();
rG();
rEv();
rInt();
rHelp();
renderLinks();
checkDue();
tickRem();
rStats();

setInterval(tickRem, 30000);
setInterval(checkDue, 3600000);
setTimeout(welcome, 700);
