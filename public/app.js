import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, doc as fsDoc, getDocs, setDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

/* =========================================================
   FREE FIREBASE SETUP (Optional - uses localStorage until filled in)
   Paste your firebaseConfig from Firebase Console > Project Settings
   ========================================================= */
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCJz3Ho47c9RfXXrg0M-vqEwrra6Anupus",
  authDomain: "harada-tracker-16100.firebaseapp.com",
  projectId: "harada-tracker-16100",
  storageBucket: "harada-tracker-16100.firebasestorage.app",
  messagingSenderId: "202204460954",
  appId: "1:202204460954:web:513a49bca52d9b1a07ac23"
};

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const pad = n => String(n).padStart(2, '0');

const blank = () => ({ goal: '', pillars: Array.from({ length: 8 }, () => ({ name: '', actions: [] })), habits: [] });

let data = { setup: blank() };
let fbAuth = null, fbDb = null, currentUser = null;
let ready = false, tab = 'Today', date = new Date(), pillar = null, open = {}, pillarFilter = 'all';

const Y = () => date.getFullYear();
const mk = (d = date) => 'm-' + d.getFullYear() + '-' + pad(d.getMonth() + 1);
const yk = (d = date) => 'y-' + d.getFullYear();
const weekStart = (d = date) => {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  s.setDate(s.getDate() - s.getDay());
  return s;
};
const wk = (d = date) => {
  const s = weekStart(d);
  return 'w-' + s.getFullYear() + '-' + pad(s.getMonth() + 1) + '-' + pad(s.getDate());
};
const weekRangeLabel = (d = date) => {
  const s = weekStart(d);
  const e = new Date(s); e.setDate(s.getDate() + 6);
  const opt = { month: 'short', day: 'numeric' };
  return s.toLocaleDateString(undefined, opt) + ' – ' + e.toLocaleDateString(undefined, s.getMonth() === e.getMonth() ? { day: 'numeric' } : opt);
};

const doc = k => data[k] || (data[k] = { done: {}, checks: {}, logs: {}, reflections: {}, skipDays: {} });
const keyOf = h =>
  h.f === 'd' ? [mk(), date.getDate() + '|' + h.id] :
  h.f === 'w' ? [wk(), 'w|' + h.id] :
  h.f === 'm' ? [mk(), 'm|' + h.id] :
  [yk(), 'y|' + h.id];

let queue = Promise.resolve();
function save(k) {
  if (!ready) return;
  const v = JSON.parse(JSON.stringify(data[k]));
  if (fbDb && currentUser) {
    queue = queue
      .then(() => setDoc(fsDoc(fbDb, 'users', currentUser.uid, 'harada', k), v))
      .then(() => { $('#msg').textContent = 'Saved to account (' + currentUser.email + ')'; })
      .catch(() => { $('#msg').textContent = 'Could not save to cloud. Check connection.'; });
  } else {
    try { localStorage.setItem('harada', JSON.stringify(data)); }
    catch (e) { $('#msg').textContent = 'This browser cannot save your changes.'; }
  }
}

async function loadCloudData(uid) {
  const fresh = { setup: blank() };
  const snap = await getDocs(collection(fbDb, 'users', uid, 'harada'));
  snap.forEach(d => { fresh[d.id] = JSON.parse(JSON.stringify(d.data())); });
  data = fresh;
}

function loadLocalData() {
  data = { setup: blank() };
  try { Object.assign(data, JSON.parse(localStorage.getItem('harada') || '{}')); } catch (e) {}
}

function updateAuthUI() {
  const btn = $('#authBtn');
  if (!fbAuth) { btn.hidden = true; return; }
  btn.hidden = false;
  btn.textContent = currentUser ? 'Sign out' : 'Sign in';
}

function showAuthDialog(mode = 'signin') {
  const d = $('#dlg');
  const isUp = mode === 'signup';
  d.innerHTML = `
    <h2>${isUp ? 'Create account' : 'Sign in'}</h2>
    <p class="mute">${isUp ? 'Make a free account to save and sync your goals.' : 'Welcome back. Sign in to sync your goals.'}</p>
    <form id="authForm" novalidate>
      <label>Email<input type="email" id="ae" autocomplete="email" placeholder="you@example.com"></label>
      <label>Password<input type="password" id="ap" autocomplete="${isUp ? 'new-password' : 'current-password'}" placeholder="At least 6 characters"></label>
      ${isUp ? `<label>Confirm password<input type="password" id="ap2" autocomplete="new-password" placeholder="Type password again"></label>` : ''}
      <p id="aerr" class="mute auth-err"></p>
      <div class="row">
        <button type="button" id="no">Cancel</button>
        <button type="submit" class="p" id="goBtn">${isUp ? 'Create account' : 'Sign in'}</button>
      </div>
    </form>
    <p class="mute auth-swap">
      ${isUp ? 'Already have an account?' : 'New here?'}
      <button type="button" id="swap">${isUp ? 'Sign in' : 'Sign up'}</button>
    </p>`;

  d.showModal();
  $('#no').onclick = () => d.close();
  $('#swap').onclick = () => { d.close(); showAuthDialog(isUp ? 'signin' : 'signup'); };

  $('#authForm').onsubmit = async (e) => {
    e.preventDefault();
    const email = $('#ae').value.trim();
    const pass = $('#ap').value;
    const errEl = $('#aerr');
    const btn = $('#goBtn');

    if (!email || !email.includes('@')) { errEl.textContent = 'Enter a valid email address.'; return; }
    if (pass.length < 6) { errEl.textContent = 'Password must be at least 6 characters.'; return; }
    if (isUp && pass !== $('#ap2').value) { errEl.textContent = 'Passwords do not match.'; return; }

    errEl.textContent = '';
    btn.disabled = true;
    btn.textContent = isUp ? 'Creating…' : 'Signing in…';

    try {
      if (isUp) await createUserWithEmailAndPassword(fbAuth, email, pass);
      else await signInWithEmailAndPassword(fbAuth, email, pass);
      d.close();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = isUp ? 'Create account' : 'Sign in';
      errEl.textContent =
        err.code === 'auth/email-already-in-use' ? 'That email already has an account. Try signing in.' :
        err.code === 'auth/invalid-credential' ? 'Wrong email or password.' :
        err.message.replace(/^Firebase:\s*/i, '');
    }
  };
}

$('#authBtn').onclick = () => {
  if (currentUser) signOut(fbAuth);
  else showAuthDialog('signin');
};

// Minimal PDF 1.4 generator for plain-text backup downloads (no external libraries)
function createSimplePdf(lines) {
  const escPdf = s => String(s).replace(/[^\x20-\x7E]/g, '-').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const wrapped = [];
  for (const line of lines) {
    const str = String(line);
    if (!str) { wrapped.push(''); continue; }
    for (let i = 0; i < str.length; i += 88) wrapped.push(str.slice(i, i + 88));
  }

  const perPage = 46;
  const pages = [];
  for (let i = 0; i < wrapped.length; i += perPage) pages.push(wrapped.slice(i, i + perPage));
  if (!pages.length) pages.push(['Harada Tracker Backup']);

  const objects = [];
  const addObj = body => { objects.push(body); return objects.length; };

  const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pagesId = addObj(''); // placeholder
  const pageIds = [];

  for (const pageLines of pages) {
    const ops = ['BT', '/F1 10 Tf', '48 748 Td', '15 TL'];
    pageLines.forEach((l, idx) => {
      if (idx === 0) ops.push(`(${escPdf(l)}) Tj`);
      else ops.push(`T* (${escPdf(l)}) Tj`);
    });
    ops.push('ET');
    const stream = ops.join('\n');
    const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = addObj(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    pageIds.push(`${pageId} 0 R`);
  }

  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.join(' ')}] /Count ${pageIds.length} >>`;
  const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return new Blob([pdf], { type: 'application/pdf' });
}

function collectReportData() {
  const y = Y();
  const s = S(y);
  const yr = yearRate(y);
  const mr = monthRate(y, date.getMonth());
  const wr = weekRate(weekStart(date));
  const logs = Object.values(doc(mk(date)).logs || {}).filter(x => x.a != null);
  return { y, s, yr, mr, wr, logs };
}

function downloadPdfBackup() {
  const { y, s, yr, mr, wr, logs } = collectReportData();
  const lines = [
    `Harada Tracker Backup - ${y}`,
    `Exported: ${new Date().toLocaleDateString()}`,
    `Completion: Year ${yr.p} (${yr.c}/${yr.n}) | Month ${mr.p} (${mr.c}/${mr.n}) | Week ${wr.p} (${wr.c}/${wr.n})`,
    '',
    `Main Goal: ${s.goal || '(none)'}`,
    '',
    'Pillars & Actions:'
  ];

  s.pillars.forEach((p, i) => {
    if (p.name || p.actions?.length) {
      lines.push(`  ${i + 1}. ${p.name || 'Untitled pillar'}`);
      if (p.actions?.length) lines.push(`     Actions: ${p.actions.join(', ')}`);
    }
  });

  const addFreqLines = (freq, title) => {
    lines.push('', `${title}:`);
    const list = s.habits.filter(h => h.f === freq && !h.off);
    if (!list.length) { lines.push('  (none)'); return; }
    list.forEach(h => {
      const st = freq === 'd' ? habitStreak(h) : 0;
      const pName = h.pillar != null ? s.pillars[h.pillar]?.name : '';
      const pTag = pName ? ` [pillar: ${pName}]` : '';
      const steps = h.steps?.length ? ` [steps: ${h.steps.join('; ')}]` : '';
      lines.push(`  - ${h.name}${pTag}${st ? ` (${st}-day streak)` : ''}${steps}`);
    });
  };

  addFreqLines('d', 'Daily Habits');
  addFreqLines('w', 'Weekly Habits');
  addFreqLines('m', 'Monthly Habits');
  addFreqLines('y', 'Yearly Habits');

  lines.push('', `Logged Reflections (${date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}):`);
  if (!logs.length) lines.push('  (none)');
  else logs.forEach(l => lines.push(`  - ${l.name}: ${l.b}/10 -> ${l.a}/10${l.note ? ` ("${l.note}")` : ''}`));

  const blob = createSimplePdf(lines);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `harada-tracker-${y}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openPrintPreview() {
  const { y, s, yr, mr, wr, logs } = collectReportData();

  const fmtHabits = (freq, label) => {
    const list = s.habits.filter(h => h.f === freq && !h.off);
    if (!list.length) return `<p class="mute">No ${label.toLowerCase()} habits.</p>`;
    return `<ul class="print-list">${list.map(h => {
      const st = freq === 'd' ? habitStreak(h) : 0;
      const pName = h.pillar != null ? s.pillars[h.pillar]?.name : '';
      const pTag = pName ? ` · <i>${esc(pName)}</i>` : '';
      const steps = h.steps?.length ? ` — steps: ${h.steps.map(esc).join('; ')}` : '';
      return `<li><b>${esc(h.name)}</b>${pTag}${st ? ` (${st}-day streak)` : ''}${esc(steps)}</li>`;
    }).join('')}</ul>`;
  };

  const gridCells = [];
  for (let i = 0; i < 9; i++) {
    if (i === 4) {
      gridCells.push(`<div class="print-cell mid">${esc(s.goal || 'Main goal')}</div>`);
    } else {
      const pIdx = i > 4 ? i - 1 : i;
      const p = s.pillars[pIdx];
      const actions = p?.actions?.length ? `<div class="mute">${p.actions.map(esc).join(', ')}</div>` : '';
      gridCells.push(`<div class="print-cell"><b>${esc(p?.name || 'Pillar ' + (pIdx + 1))}</b>${actions}</div>`);
    }
  }

  const pillarsDetail = s.pillars
    .map((p, idx) => (p.name || p.actions?.length)
      ? `<div class="print-pillar"><b>${idx + 1}. ${esc(p.name || 'Untitled pillar')}</b>${p.actions?.length ? `<ul class="print-list">${p.actions.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}</div>`
      : '')
    .filter(Boolean)
    .join('');

  const logsHtml = logs.length
    ? `<ul class="print-list">${logs.map(l => `<li><b>${esc(l.name)}</b>: motivation ${l.b}/10 → felt ${l.a}/10${l.note ? ` — "${esc(l.note)}"` : ''}</li>`).join('')}</ul>`
    : '<p class="mute">No before/after logs for this month.</p>';

  let container = $('#printReport');
  if (!container) {
    container = document.createElement('section');
    container.id = 'printReport';
    document.body.appendChild(container);
  }

  container.className = 'open';
  container.innerHTML = `
    <div class="print-sheet">
      <div class="print-bar">
        <b>PDF Backup Preview</b>
        <div class="actions">
          <button type="button" class="p" id="downloadPdfBtn">Download PDF</button>
          <button type="button" id="closePrintBtn">Close</button>
        </div>
      </div>
      <h1>Harada Tracker Backup — ${y}</h1>
      <div class="print-meta">
        Exported ${new Date().toLocaleDateString()} ·
        Year: <b>${yr.p}</b> (${yr.c}/${yr.n}) ·
        Month: <b>${mr.p}</b> (${mr.c}/${mr.n}) ·
        Week: <b>${wr.p}</b> (${wr.c}/${wr.n})
      </div>
      <h2>Main Goal & 3×3 Grid</h2>
      <div class="print-grid">${gridCells.join('')}</div>
      ${pillarsDetail ? `<h2>Pillars & Actions</h2>${pillarsDetail}` : ''}
      <h2>Daily Habits</h2>${fmtHabits('d', 'Daily')}
      <h2>Weekly Habits</h2>${fmtHabits('w', 'Weekly')}
      <h2>Monthly Habits</h2>${fmtHabits('m', 'Monthly')}
      <h2>Yearly Habits</h2>${fmtHabits('y', 'Yearly')}
      <h2>Logged Reflections (${date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })})</h2>
      ${logsHtml}
    </div>
  `;

  $('#downloadPdfBtn').onclick = downloadPdfBackup;
  $('#closePrintBtn').onclick = () => {
    container.className = '';
    container.innerHTML = '';
  };
}

$('#pdfBtn').onclick = openPrintPreview;

async function init() {
  if (FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId) {
    try {
      const app = initializeApp(FIREBASE_CONFIG);
      fbAuth = getAuth(app);
      fbDb = getFirestore(app);
      onAuthStateChanged(fbAuth, async (user) => {
        currentUser = user;
        updateAuthUI();
        if (user) {
          $('#msg').textContent = 'Loading cloud data…';
          try {
            await loadCloudData(user.uid);
            $('#msg').textContent = 'Synced as ' + user.email;
          } catch (e) {
            $('#msg').textContent = 'Error loading cloud data.';
          }
        } else {
          loadLocalData();
          $('#msg').textContent = 'Local mode (sign in to sync)';
        }
        ready = true;
        render();
      });
      return;
    } catch (e) {
      $('#msg').textContent = 'Firebase config error; using local mode.';
    }
  }
  loadLocalData();
  $('#msg').textContent = 'Saving on this device only.';
  ready = true;
  render();
}

function item(h) {
  const [k, id] = keyOf(h), d = doc(k), on = d.done[id], ch = d.checks[id] || [], log = d.logs[id];
  const st = h.f === 'd' ? habitStreak(h) : 0;
  const streakBadge = st ? ` · 🔥 ${st}d` : '';
  const pName = h.pillar != null ? S().pillars[h.pillar]?.name : '';
  const pillarTag = pName ? `<span class="pillar-tag">${esc(pName)}</span>` : '';
  const status = log ? 'Motivation ' + log.b + (log.a != null ? ', felt ' + log.a : ', not finished') : h.steps.length ? ch.length + ' of ' + h.steps.length + ' steps' : '';
  return `<div class="item ${on ? 'done' : ''}"><div class="row"><button class="box" data-a="tick" data-id="${esc(h.id)}" aria-label="Mark done" aria-pressed="${!!on}">${on ? '✓' : ''}</button>
  <button class="name" data-a="open" data-id="${esc(h.id)}">${esc(h.name)}${pillarTag}<div class="mute">${status}${streakBadge}</div></button>
  <button data-a="go" data-id="${esc(h.id)}">${log && log.a == null ? 'Finish' : 'Start'}</button></div>
  ${open[h.id] ? h.steps.map((s, i) => `<label class="step"><input type="checkbox" data-step="${i}" data-id="${esc(h.id)}" ${ch.includes(i) ? 'checked' : ''}>${esc(s)}</label>`).join('') + `<button data-a="edit" data-id="${esc(h.id)}">Edit goal</button>` : ''}</div>`;
}

const made = x => new Date(parseInt(x.id.slice(1), 36));
const past = x => made(x).getFullYear() <= Y() && (!x.off || new Date(x.off).getFullYear() >= Y());
function shown(x) {
  const [k, id] = keyOf(x); if (doc(k).done[id]) return true;
  if (made(x).getFullYear() > Y()) return false; if (!x.off) return true;
  const o = new Date(x.off), v = date;
  if (x.f === 'y') return Y() < o.getFullYear();
  if (x.f === 'm') return new Date(Y(), v.getMonth()) < new Date(o.getFullYear(), o.getMonth());
  if (x.f === 'w') return weekStart(v) < weekStart(o);
  return new Date(v).setHours(0, 0, 0, 0) < new Date(o).setHours(0, 0, 0, 0);
}

function picker() {
  const now = new Date().getFullYear(), ys = new Set([2026, now, now + 1, Y()]);
  Object.keys(data).forEach(k => { const m = k.match(/\d{4}/); if (m) ys.add(+m[0]); });
  return `<label class="mute">Year<select id="yr">${[...ys].sort((a, b) => b - a).map(y => `<option ${y === Y() ? 'selected' : ''}>${y}</option>`).join('')}</select></label>`;
}

const sk = (y = Y()) => y === 2026 ? 'setup' : 'setup-' + y;
const S = (y = Y()) => data[sk(y)] || (data[sk(y)] = blank());
const used = s => s && (s.goal || s.habits.length || s.pillars.some(p => p.name));
function list(f) {
  const a = S().habits.filter(h =>
    h.f === f &&
    shown(h) &&
    (pillarFilter === 'all' || String(h.pillar ?? '') === pillarFilter)
  );
  return a.length ? a.map(item).join('') : `<p class="mute">Nothing here yet. Tap Add a goal below. You only need to add it once.</p>`;
}
const head = (t) => `<div class="row"><button data-a="move" data-n="-1" aria-label="Previous">‹</button><h1>${t}</h1><button data-a="move" data-n="1" aria-label="Next">›</button></div>`;
const add = f => `<button class="p" data-a="new" data-f="${f}">Add a goal</button>`;

function tally(y, m, d, f) {
  const done = (data['m-' + y + '-' + pad(m + 1)] || { done: {} }).done, end = new Date(y, m, d, 23, 59, 59); let c = 0, n = 0;
  S(y).habits.filter(x => x.f === f).forEach(x => { const on = done[(f === 'd' ? d : 'm') + '|' + x.id]; if (on || (parseInt(x.id.slice(1), 36) <= end && !(x.off <= end))) { n++; if (on) c++; } });
  return { c, n };
}
const color = (t, open) => !t.n ? '' : t.c === t.n ? 'g' : t.c ? 'y' : open ? '' : 'r', mark = { g: '✓', y: '◐', r: '✕', '': '' };

// Nth weekday of a month (e.g., 3rd Monday of Jan: weekday=1, n=3)
const nthWeekday = (y, m, weekday, n) => {
  const first = new Date(y, m, 1).getDay();
  return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
};
// Last weekday of a month (e.g., last Monday of May: weekday=1)
const lastWeekday = (y, m, weekday) => {
  const last = new Date(y, m + 1, 0);
  return last.getDate() - ((last.getDay() - weekday + 7) % 7);
};
// Observed date for fixed holidays (Sat -> Fri, Sun -> Mon)
const observed = (y, m, d) => {
  const dt = new Date(y, m, d), wd = dt.getDay();
  if (wd === 6) dt.setDate(d - 1);
  if (wd === 0) dt.setDate(d + 1);
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
};

const holidayCache = {};
function getBankHolidays(y) {
  if (holidayCache[y]) return holidayCache[y];
  const s = new Set([
    // Fixed holidays (checked for y, plus y+1 in case Jan 1 is observed Dec 31)
    observed(y, 0, 1),    // New Year's Day
    observed(y + 1, 0, 1),// Next New Year's Day (if observed Dec 31)
    observed(y, 5, 19),   // Juneteenth
    observed(y, 6, 4),    // Independence Day
    observed(y, 10, 11),  // Veterans Day
    observed(y, 11, 25),  // Christmas Day
    // Floating holidays
    `${y}-01-${pad(nthWeekday(y, 0, 1, 3))}`,  // MLK Jr. Day
    `${y}-02-${pad(nthWeekday(y, 1, 1, 3))}`,  // Presidents' Day
    `${y}-05-${pad(lastWeekday(y, 4, 1))}`,    // Memorial Day
    `${y}-09-${pad(nthWeekday(y, 8, 1, 1))}`,  // Labor Day
    `${y}-10-${pad(nthWeekday(y, 9, 1, 2))}`,  // Columbus / Indigenous Peoples' Day
    `${y}-11-${pad(nthWeekday(y, 10, 4, 4))}`, // Thanksgiving Day
  ]);
  return (holidayCache[y] = s);
}

const isBankHoliday = (y, m, d) => getBankHolidays(y).has(`${y}-${pad(m + 1)}-${pad(d)}`);

const skipMap = (y, m) => {
  const k = 'm-' + y + '-' + pad(m + 1);
  return (data[k] && data[k].skipDays) || {};
};
const isSkipDay = (y, m, d) => Boolean(skipMap(y, m)[String(d)]);
const isNeutralDay = (y, m, d) => isBankHoliday(y, m, d) || isSkipDay(y, m, d);

function toggleSkipDay(d = date, reason = 'Rest day') {
  const mKey = mk(d);
  const mDoc = doc(mKey);
  if (!mDoc.skipDays) mDoc.skipDays = {};
  const dayKey = String(d.getDate());
  if (mDoc.skipDays[dayKey]) {
    delete mDoc.skipDays[dayKey];
  } else {
    mDoc.skipDays[dayKey] = reason || 'Rest day';
  }
  save(mKey);
}

const pct = (c, n) => n ? Math.round((c / n) * 100) + '%' : '—';

// Count consecutive completed days for a daily habit, skipping holidays & rest/skip days
function habitStreak(h, fromDate = date) {
  let streak = 0;
  const d = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
  const today = new Date(); today.setHours(0, 0, 0, 0);
  if (d > today) d.setTime(today.getTime());

  // If today isn't checked off yet (or is a neutral day), start checking from yesterday
  const curDone = (data[mk(d)] || { done: {} }).done[d.getDate() + '|' + h.id];
  if (!curDone) d.setDate(d.getDate() - 1);

  for (let i = 0; i < 366; i++) {
    const y = d.getFullYear(), m = d.getMonth(), day = d.getDate();
    if (d < new Date(made(h).setHours(0, 0, 0, 0))) break;
    if (isNeutralDay(y, m, day)) { d.setDate(day - 1); continue; }
    const on = (data[mk(d)] || { done: {} }).done[day + '|' + h.id];
    if (on) { streak++; d.setDate(day - 1); }
    else break;
  }
  return streak;
}

// Overall completion % for a given week (daily + weekly habits, skipping neutral days)
function weekRate(ws) {
  let c = 0, n = 0;
  const wKey = wk(ws);
  S(ws.getFullYear()).habits.filter(x => x.f === 'w' && shown(x)).forEach(x => {
    n++; if ((data[wKey] || { done: {} }).done['w|' + x.id]) c++;
  });
  for (let i = 0; i < 7; i++) {
    const d = new Date(ws); d.setDate(ws.getDate() + i);
    if (d > new Date() || isNeutralDay(d.getFullYear(), d.getMonth(), d.getDate())) continue;
    const x = tally(d.getFullYear(), d.getMonth(), d.getDate(), 'd');
    c += x.c; n += x.n;
  }
  return { c, n, p: pct(c, n) };
}

// Overall completion % for a given month (daily + monthly habits, skipping neutral days)
function monthRate(y, m) {
  const now = new Date();
  const cur = y === now.getFullYear() && m === now.getMonth();
  const last = cur ? now.getDate() : new Date(y, m + 1, 0).getDate();
  const t = tally(y, m, last, 'm');
  for (let d = 1; d <= last; d++) {
    if (isNeutralDay(y, m, d)) continue;
    const x = tally(y, m, d, 'd');
    t.c += x.c; t.n += x.n;
  }
  return { c: t.c, n: t.n, p: pct(t.c, t.n) };
}

// Overall completion % for the year (daily + monthly + yearly habits, skipping neutral days)
function yearRate(y) {
  let c = 0, n = 0;
  const yKey = 'y-' + y;
  S(y).habits.filter(x => x.f === 'y' && past(x)).forEach(x => {
    n++; if ((data[yKey] || { done: {} }).done['y|' + x.id]) c++;
  });
  for (let m = 0; m < 12; m++) {
    const r = monthRate(y, m);
    c += r.c; n += r.n;
  }
  return { c, n, p: pct(c, n) };
}

function dayState(y, m, d) {
  if (isNeutralDay(y, m, d)) return '';
  const t = new Date().setHours(0, 0, 0, 0), x = +new Date(y, m, d);
  return x > t ? '' : color(tally(y, m, d, 'd'), x === t);
}

function monthState(y, m) {
  const now = new Date(); if (new Date(y, m, 1) > now) return '';
  const cur = y === now.getFullYear() && m === now.getMonth();
  const last = cur ? now.getDate() : new Date(y, m + 1, 0).getDate();
  const t = tally(y, m, last, 'm');
  for (let d = 1; d <= last; d++) {
    if (isNeutralDay(y, m, d)) continue;
    const x = tally(y, m, d, 'd');
    t.c += x.c;
    t.n += x.n;
  }
  return color(t, cur);
}

function render() {
  const s = S(), hs = s.habits; let h = '';
  if (tab === 'Today') {
    const d = hs.filter(x => x.f === 'd' && shown(x) && (pillarFilter === 'all' || String(x.pillar ?? '') === pillarFilter));
    const n = d.filter(x => doc(mk()).done[keyOf(x)[1]]).length;
    const rate = d.length ? ` · <b>${pct(n, d.length)}</b>` : '';
    const mKey = mk();
    const refMap = doc(mKey).reflections || (doc(mKey).reflections = {});
    const dayKey = String(date.getDate());
    const noteVal = refMap[dayKey] || '';

    const activePillars = s.pillars.map((p, i) => ({ i, name: p.name })).filter(x => x.name);
    const filterHtml = activePillars.length
      ? `<div class="filter-row"><label class="mute" for="pillarFilter">Pillar</label><select id="pillarFilter"><option value="all">All pillars</option>${activePillars.map(x => `<option value="${x.i}" ${String(x.i) === pillarFilter ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>`
      : '';

    const skipReason = skipMap(Y(), date.getMonth())[dayKey];
    const hol = isBankHoliday(Y(), date.getMonth(), date.getDate());
    const restHtml = `<div class="item rest-banner">
      <span class="mute">${skipReason ? `Rest/skip day: <b>${esc(skipReason)}</b>` : hol ? 'Bank holiday (neutral)' : 'Active day'}</span>
      <button type="button" data-a="skip">${skipReason ? 'Unmark rest day' : 'Mark rest/skip day'}</button>
    </div>`;

    h = head(date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })) +
      `<p class="mute">${d.length ? n + ' of ' + d.length + ' done' + rate + '. One is enough to get moving.' : 'Start small: add one goal.'}</p>` +
      filterHtml + restHtml +
      list('d') + add('d') +
      `<div class="item reflection-card">
        <label for="dailyReflection"><b>Daily reflection</b> <span class="mute">(optional)</span></label>
        <textarea id="dailyReflection" placeholder="What went well today? What will you adjust tomorrow?">${esc(noteVal)}</textarea>
        <div class="mute" id="refSaved">${noteVal ? 'Saved for this day.' : 'Saves automatically when you leave the box.'}</div>
      </div>`;
  } else if (tab === 'Week') {
    const ws = weekStart(date);
    const wr = weekRate(ws);
    const days = Array.from({ length: 7 }, (_, i) => { const x = new Date(ws); x.setDate(ws.getDate() + i); return x; });
    h = head(weekRangeLabel(date)) +
      `<p class="mute">Week completion: <b>${wr.p}</b> (${wr.c}/${wr.n})</p>` +
      '<h2>Weekly checklist</h2>' + list('w') + add('w') +
      '<h2>Daily habits this week</h2>' +
      hs.filter(x => x.f === 'd' && past(x)).map(x => {
        let c = 0, possible = 0;
        const g = days.map(d => {
          const isNeutral = isNeutralDay(d.getFullYear(), d.getMonth(), d.getDate());
          if (!isNeutral) possible++;
          const on = (data[mk(d)] || { done: {} }).done[d.getDate() + '|' + x.id];
          if (on) c++;
          const lbl = ['S', 'M', 'T', 'W', 'T', 'F', 'S'][d.getDay()];
          return `<span class="${on ? 'on' : ''}">${lbl}<br>${d.getDate()}</span>`;
        }).join('');
        const st = habitStreak(x);
        return `<div class="item">${esc(x.name)}<div class="mute">${c} of ${possible} days (${pct(c, possible)})${st ? ` · 🔥 ${st}-day streak` : ''}</div><div class="dots">${g}</div></div>`;
      }).join('');
  } else if (tab === 'Month') {
    const days = new Date(Y(), date.getMonth() + 1, 0).getDate(), done = doc(mk()).done;
    const mr = monthRate(Y(), date.getMonth());
    h = head(date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })) +
      `<p class="mute">Month completion: <b>${mr.p}</b> (${mr.c}/${mr.n})</p>` +
      '<h2>Monthly checklist</h2>' + list('m') + add('m') +
      '<h2>Daily habits this month</h2>' +
      hs.filter(x => x.f === 'd' && past(x)).map(x => {
        let c = 0, g = '';
        for (let i = 1; i <= days; i++) {
          const on = done[i + '|' + x.id];
          if (on) c++;
          g += `<span class="${on ? 'on' : ''}">${i}</span>`;
        }
        const st = habitStreak(x);
        return `<div class="item">${esc(x.name)}<div class="mute">${c} days (${pct(c, days)})${st ? ` · 🔥 ${st}-day streak` : ''}</div><div class="dots">${g}</div></div>`;
      }).join('');
    const l = Object.values(doc(mk()).logs).filter(x => x.a != null), avg = k => (l.reduce((t, x) => t + x[k], 0) / l.length).toFixed(1);
    h += '<h2>Before and after</h2>' + (l.length ? `<p>Across ${l.length} logged: motivation before <b>${avg('b')}</b>, feeling after <b>${avg('a')}</b>.</p>` + l.filter(x => x.note).map(x => `<p class="mute">${esc(x.name)}: ${esc(x.note)}</p>`).join('') : '<p class="mute">Tap Start on a habit to log your first one.</p>');
  } else if (tab === 'Calendar') {
    const m = date.getMonth(), days = new Date(Y(), m + 1, 0).getDate();
    let g = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(x => `<b class="mute">${x}</b>`).join('') + '<i></i>'.repeat(new Date(Y(), m, 1).getDay());
    for (let d = 1; d <= days; d++) { const c = dayState(Y(), m, d); g += `<button class="${c}" data-a="day" data-i="${d}">${d}<br>${mark[c]}</button>`; }
    h = head(date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })) + `<p class="mute">✓ all done, ◐ some done, ✕ none done. Tap a day to see it.</p><div class="dots">${g}</div><h2>Months of ${Y()}</h2><div class="grid">` + Array.from({ length: 12 }, (_, i) => { const c = monthState(Y(), i); return `<button class="${c}" data-a="mon" data-i="${i}">${new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'short' })} ${mark[c]}</button>`; }).join('') + '</div>';
  } else if (tab === 'Year') {
    const yr = yearRate(Y());
    h = head(Y()) +
      `<p class="mute">Year completion: <b>${yr.p}</b> (${yr.c}/${yr.n})</p>` +
      (s.goal ? `<p>${esc(s.goal)}</p>` : '') +
      '<h2>Yearly checklist</h2>' + list('y') + add('y') +
      '<h2>Days done each month</h2>' +
      hs.filter(x => x.f === 'd' && past(x)).map(x => `<div class="item">${esc(x.name)}<div class="dots">${Array.from({ length: 12 }, (_, m) => { const c = Object.keys((data['m-' + Y() + '-' + pad(m + 1)] || { done: {} }).done).filter(k => k.split('|')[1] === x.id && k[0] !== 'm').length; return `<span class="${c ? 'on' : ''}">${'JFMAMJJASOND'[m]} ${c}</span>`; }).join('')}</div></div>`).join('');
  } else {
    const p = pillar == null ? null : s.pillars[pillar];
    const cells = p ? p.actions : s.pillars.map(x => x.name), mid = p ? p.name || 'Pillar' : s.goal || 'Main goal';
    let n = 0, g = ''; for (let i = 0; i < 9; i++) { if (i === 4) g += `<button class="mid" data-a="${p ? 'pe' : 'goal'}">${esc(mid)}</button>`; else { g += `<button data-a="cell" data-i="${n}">${esc(cells[n] || '+')}</button>`; n++; } }
    h = (!used(s) && used(data[sk(Y() - 1)]) ? `<p><button data-a="copy">Copy grid and goals from ${Y() - 1}</button></p>` : '') + `<h1>${p ? 'Actions' : 'My grid'} ${Y()}</h1><p class="mute">${p ? 'Tap an action to add it to a tracker. Tap the center to edit this pillar.' : 'Tap the center for your main goal, or a square to open a pillar.'}</p><div class="grid">${g}</div>` + (p ? '<p><button data-a="back">Back to all pillars</button></p>' : '') + '<p>' + add('d') + '</p>';
  }
  $('#view').innerHTML = picker() + h;
  $('#nav').innerHTML = ['Today', 'Week', 'Month', 'Year', 'Calendar', 'Grid'].map(t => `<button data-a="tab" data-t="${t}" aria-current="${t === tab}">${t}</button>`).join('');
}

function sheet(html, ok, fn) {
  const d = $('#dlg'); d.innerHTML = html + `<div class="row"><button id="no">Cancel</button><button class="p" id="ok">${ok}</button></div>`;
  d.showModal(); $('#no').onclick = () => d.close(); $('#ok').onclick = () => { if (fn() !== false) { d.close(); save(sk()); render(); } };
}
const range = (id, t) => `<label>${t}: <b id="${id}v">5</b> / 10<input type="range" id="${id}" min="0" max="10" value="5" oninput="document.getElementById('${id}v').textContent=this.value"></label>`;
function edit(h, f, name = '', pillarIdx = null) {
  const pillars = S().pillars;
  const opts = `<option value="">None</option>` + pillars
    .map((p, i) => `<option value="${i}">${esc(p.name || 'Pillar ' + (i + 1))}</option>`)
    .join('');
  sheet(`<h2>${h ? 'Edit goal' : 'New goal'}</h2><label>Goal<input id="n" value="${esc(h ? h.name : name)}"></label><label>How often<select id="f"><option value="d">Daily (comes back every day)</option><option value="w">Weekly (comes back every week)</option><option value="m">Monthly (comes back every month)</option><option value="y">Yearly (stays all year)</option></select></label><label>Pillar<select id="p">${opts}</select></label><label>Checklist, one step per line<textarea id="s" rows="4" placeholder="Put on shoes&#10;Step outside">${esc(h ? h.steps.join('\n') : '')}</textarea></label>${h ? '<p><button type="button" class="danger" id="rm">Remove goal</button></p>' : ''}`, 'Save goal', () => {
    const v = $('#n').value.trim(); if (!v) return false;
    const o = h || { id: 'h' + Date.now().toString(36) };
    o.name = v;
    o.f = $('#f').value;
    const pv = $('#p').value;
    o.pillar = pv === '' ? null : +pv;
    o.steps = $('#s').value.split('\n').map(x => x.trim()).filter(Boolean);
    if (!h) S().habits.push(o);
  });
  $('#f').value = h ? h.f : f;
  const curP = h ? h.pillar : pillarIdx;
  $('#p').value = curP == null ? '' : String(curP);
  if (h) $('#rm').onclick = e => {
    if (e.target.dataset.sure) {
      const setupDoc = S();
      const idx = setupDoc.habits.findIndex(x => x.id === h.id);
      if (idx !== -1) setupDoc.habits.splice(idx, 1);
      delete open[h.id];
      save(sk());
      $('#dlg').close();
      render();
    } else {
      e.target.dataset.sure = 1;
      e.target.textContent = 'Tap again to remove';
    }
  };
}
function go(h) {
  const [k, id] = keyOf(h), d = doc(k), log = d.logs[id];
  if (!log || log.a != null) {
    sheet(`<h2>${esc(h.name)}</h2>${range('b', 'Motivation right now')}<p class="mute">Low is fine. ${h.steps[0] ? 'Only do this first: ' + esc(h.steps[0]) : 'Just do two minutes.'}</p>`, 'Start', () => { d.logs[id] = { name: h.name, b: +$('#b').value }; open[h.id] = true; save(k); });
  } else {
    sheet(`<h2>${esc(h.name)}</h2>${range('a', 'How you feel now')}<label>Note (optional)<input id="note"></label>`, 'Log and check off', () => { log.a = +$('#a').value; log.note = $('#note').value.trim(); d.done[id] = 1; save(k); });
  }
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b || !ready) return;
  const a = b.dataset.a, s = S(), h = s.habits.find(x => x.id === b.dataset.id);
  if (a === 'tab') { const y = Y(); tab = b.dataset.t; pillar = null; date = new Date(); if (y !== date.getFullYear()) date = new Date(y, 0, 1); }
  if (a === 'copy') { const c = JSON.parse(JSON.stringify(S(Y() - 1))); c.habits = c.habits.filter(x => !x.off); data[sk()] = c; save(sk()); }
  if (a === 'move') {
    const n = +b.dataset.n;
    if (tab === 'Today') date.setDate(date.getDate() + n);
    else if (tab === 'Week') date.setDate(date.getDate() + n * 7);
    else if (tab === 'Month' || tab === 'Calendar') { date.setDate(1); date.setMonth(date.getMonth() + n); }
    else date.setFullYear(Y() + n);
  }
  if (a === 'skip') {
    const cur = skipMap(Y(), date.getMonth())[String(date.getDate())];
    if (cur) { toggleSkipDay(date); }
    else {
      const reason = prompt('Reason (optional, e.g. Vacation, Sick day):', 'Rest day');
      if (reason === null) return;
      toggleSkipDay(date, reason.trim() || 'Rest day');
    }
  }
  if (a === 'tick') { const [k, id] = keyOf(h), d = doc(k); if (d.done[id]) delete d.done[id]; else d.done[id] = 1; save(k); }
  if (a === 'open') open[h.id] = !open[h.id];
  if (a === 'go') return go(h);
  if (a === 'edit') return edit(h);
  if (a === 'new') return edit(null, b.dataset.f);
  if (a === 'back') pillar = null;
  if (a === 'day') { date.setDate(+b.dataset.i); tab = 'Today'; }
  if (a === 'mon') date = new Date(Y(), +b.dataset.i, 1);
  if (a === 'goal') return sheet(`<label>Main goal<textarea id="v">${esc(s.goal)}</textarea></label>`, 'Save goal', () => { s.goal = $('#v').value.trim(); });
  if (a === 'pe' || (a === 'cell' && pillar == null && !s.pillars[+b.dataset.i].name)) {
    const i = a === 'pe' ? pillar : +b.dataset.i, p = s.pillars[i];
    return sheet(`<label>Pillar<input id="v" value="${esc(p.name)}"></label><label>Up to 8 actions, one per line<textarea id="w" rows="8">${esc(p.actions.join('\n'))}</textarea></label>`, 'Save pillar', () => { p.name = $('#v').value.trim(); p.actions = $('#w').value.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 8); });
  }
  if (a === 'cell') {
    if (pillar == null) pillar = +b.dataset.i;
    else {
      const t = s.pillars[pillar].actions[+b.dataset.i];
      if (t) return edit(null, 'd', t, pillar);
      return $('.mid').click();
    }
  }
  render();
});

document.addEventListener('change', e => {
  if (e.target.id === 'yr') { const y = +e.target.value; date = new Date(); if (y !== date.getFullYear()) date = new Date(y, 0, 1); pillar = null; return render(); }
  if (e.target.id === 'pillarFilter') { pillarFilter = e.target.value; return render(); }
  if (e.target.id === 'dailyReflection') {
    const mKey = mk();
    const mDoc = doc(mKey);
    if (!mDoc.reflections) mDoc.reflections = {};
    const dayKey = String(date.getDate());
    const val = e.target.value.trim();
    if (val) mDoc.reflections[dayKey] = val;
    else delete mDoc.reflections[dayKey];
    save(mKey);
    const status = $('#refSaved');
    if (status) status.textContent = val ? 'Saved for this day.' : 'Cleared.';
    return;
  }
  const i = e.target.dataset.step; if (i == null) return;
  const h = S().habits.find(x => x.id === e.target.dataset.id), [k, id] = keyOf(h), d = doc(k), set = new Set(d.checks[id]);
  e.target.checked ? set.add(+i) : set.delete(+i); d.checks[id] = [...set]; save(k); render();
});

render();
init();