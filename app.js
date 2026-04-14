/* app.js - Frontend (full 16 built-in strategies + backend integration + localStorage fallback)
   Replace your existing app.js with this file.
*/

(() => {
  /* ---------------------------
     Config
  ---------------------------*/
  const BACKEND_BASE = (window && window.BACKEND_BASE) ? window.BACKEND_BASE : 'http://localhost:5000';
  const STRATEGIES_API = `${BACKEND_BASE}/api/strategies`;
  const TOURNAMENTS_API = `${BACKEND_BASE}/api/tournaments`;
  const STORAGE_KEY = 'axelrod_custom_strategies';
  const RECENT_TOURNEYS_KEY = 'axelrod_recent_tournaments';

  /* ---------------------------
     DOM helpers
  ---------------------------*/
  const $ = (s, el = document) => (el || document).querySelector(s);
  const $$ = (s, el = document) => Array.from((el || document).querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (p = 0.5) => Math.random() < p;

  /* ---------------------------
     PAYOFF (standard)
  ---------------------------*/
  const PAYOFF = { 'C,C': [3, 3], 'C,D': [0, 5], 'D,C': [5, 0], 'D,D': [1, 1] };

  /* ---------------------------
     Helper to build strategy metadata
  ---------------------------*/
  function makeStrategyMeta(id, name, desc, factory) {
    return { id, name, desc, factory };
  }
  function baseState() { return { myHistory: [], oppHistory: [], round: 0 }; }

  /* ---------------------------
     Full canonical 16 built-in strategies (factories included)
  ---------------------------*/
  const BuiltInStrategies = [
    makeStrategyMeta('AllC', 'All Cooperate (ALLC)', 'Always cooperate', () => {
      const s = baseState();
      return { init() { Object.assign(this, s); }, move() { return 'C'; }, receiveResult(my, opp) { this.myHistory.push(my); this.oppHistory.push(opp); } };
    }),
    makeStrategyMeta('AllD', 'All Defect (ALLD)', 'Always defect', () => {
      const s = baseState();
      return { init() { Object.assign(this, s); }, move() { return 'D'; }, receiveResult(my, opp) { this.myHistory.push(my); this.oppHistory.push(opp); } };
    }),
    makeStrategyMeta('TFT', 'Tit For Tat (TFT)', 'Start C, then mimic opponent', () => {
      const s = baseState();
      return {
        init() { Object.assign(this, s); },
        move() { if (!this.oppHistory.length) return 'C'; return this.oppHistory[this.oppHistory.length - 1]; },
        receiveResult(my, opp) { this.myHistory.push(my); this.oppHistory.push(opp); }
      };
    }),
    makeStrategyMeta('TF2T', 'Tit For Two Tats (TF2T)', 'Defect only after two consecutive opponent defections', () => {
      const s = baseState();
      return {
        init() { Object.assign(this, s); },
        move() { const o = this.oppHistory; if (o.length >= 2 && o[o.length - 1] === 'D' && o[o.length - 2] === 'D') return 'D'; return 'C'; },
        receiveResult(my, opp) { this.myHistory.push(my); this.oppHistory.push(opp); }
      };
    }),
    makeStrategyMeta('GRIM', 'Grim Trigger', 'Cooperate until opponent defects once, then always defect', () => {
      const s = baseState();
      return {
        betrayed: false,
        init() { Object.assign(this, s); this.betrayed = false; },
        move() { return this.betrayed ? 'D' : 'C'; },
        receiveResult(my, opp) { this.myHistory.push(my); this.oppHistory.push(opp); if (opp === 'D') this.betrayed = true; }
      };
    }),
    makeStrategyMeta('PAVLOV', 'Pavlov (Win-Stay, Lose-Shift)', 'Repeat last if payoff good, else flip', () => {
      const s = baseState();
      return {
        lastMove: 'C',
        init() { Object.assign(this, s); this.lastMove = 'C'; },
        move() { return this.lastMove; },
        receiveResult(my, opp) {
          this.myHistory.push(my); this.oppHistory.push(opp);
          const pair = `${my},${opp}`;
          const payoff = PAYOFF[pair] ? PAYOFF[pair][0] : 0;
          if (payoff >= 3) this.lastMove = my;
          else this.lastMove = my === 'C' ? 'D' : 'C';
        }
      };
    }),
    makeStrategyMeta('RANDOM', 'Random (50/50)', 'Random C/D', () => {
      const s = baseState();
      return { init() { Object.assign(this, s); }, move() { return rand() ? 'C' : 'D'; }, receiveResult(my, opp) { this.myHistory.push(my); this.oppHistory.push(opp); } };
    }),
    makeStrategyMeta('GRADUAL', 'Gradual', 'Punish gradually then forgive', () => {
      const s = baseState();
      return {
        punishment: 0,
        init() { Object.assign(this, s); this.punishment = 0; },
        move() { if (this.punishment > 0) { this.punishment--; return 'D'; } return 'C'; },
        receiveResult(my, opp) { this.myHistory.push(my); this.oppHistory.push(opp); if (opp === 'D') this.punishment = (this.punishment || 0) + 1; }
      };
    }),
    makeStrategyMeta('PROBER', 'Prober', 'Probe to detect retaliators', () => {
      const s = baseState();
      return {
        stage: 0, detected: null,
        init() { Object.assign(this, s); this.stage = 0; this.detected = null; },
        move() {
          const probes = ['C', 'D', 'C', 'C'];
          if (this.stage < probes.length) return probes[this.stage];
          if (this.detected === 'cooperative') return this.oppHistory[this.oppHistory.length - 1] || 'C';
          return rand(0.6) ? 'D' : 'C';
        },
        receiveResult(my, opp) {
          this.myHistory.push(my); this.oppHistory.push(opp);
          if (this.stage === 3) {
            const oppDuring = this.oppHistory.slice(0, 4);
            const defCount = oppDuring.filter(x => x === 'D').length;
            this.detected = defCount <= 1 ? 'cooperative' : 'retaliatory';
          }
          this.stage++;
        }
      };
    }),
    makeStrategyMeta('DETECTIVE', 'Detective', 'Probe then adapt', () => {
      const s = baseState();
      return {
        probe: 0,
        init() { Object.assign(this, s); this.probe = 0; },
        move() {
          const probes = ['C', 'D', 'C', 'C'];
          if (this.probe < probes.length) return probes[this.probe];
          if (this.oppHistory.every(m => m === 'D')) return 'D';
          return this.oppHistory[this.oppHistory.length - 1] || 'C';
        },
        receiveResult(my, opp) { this.myHistory.push(my); this.oppHistory.push(opp); this.probe++; }
      };
    }),
    makeStrategyMeta('GENEROUS', 'Generous TFT', 'TFT but forgives sometimes', () => {
      const s = baseState();
      return {
        generosity: 0.2,
        init() { Object.assign(this, s); },
        move() {
          if (!this.oppHistory.length) return 'C';
          const last = this.oppHistory[this.oppHistory.length - 1];
          if (last === 'C') return 'C';
          return rand(this.generosity) ? 'C' : 'D';
        },
        receiveResult(my, opp) { this.myHistory.push(my); this.oppHistory.push(opp); }
      };
    }),
    makeStrategyMeta('SUS_TFT', 'Suspicious TFT', 'Start D then TFT', () => {
      const s = baseState();
      return {
        first: true,
        init() { Object.assign(this, s); this.first = true; },
        move() { if (this.first) return 'D'; if (!this.oppHistory.length) return 'C'; return this.oppHistory[this.oppHistory.length - 1]; },
        receiveResult(my, opp) { this.myHistory.push(my); this.oppHistory.push(opp); this.first = false; }
      };
    }),
    makeStrategyMeta('TWOTITS', 'Two-Tits-For-Tat', 'Slow retaliation', () => {
      const s = baseState();
      return {
        init() { Object.assign(this, s); },
        move() {
          const o = this.oppHistory;
          const recent = o.slice(-3);
          if (recent.filter(x => x === 'D').length >= 2) return 'D';
          if (!o.length) return 'C';
          return o[o.length - 1];
        },
        receiveResult(my, opp) { this.myHistory.push(my); this.oppHistory.push(opp); }
      };
    }),
    makeStrategyMeta('NAIVE', 'Naive', 'Mostly cooperate', () => {
      const s = baseState();
      return {
        threshold: 0.3,
        init() { Object.assign(this, s); },
        move() { const o = this.oppHistory; if (o.length < 5) return 'C'; const defRate = o.filter(x => x === 'D').length / o.length; return defRate > this.threshold ? 'D' : 'C'; },
        receiveResult(my, opp) { this.myHistory.push(my); this.oppHistory.push(opp); }
      };
    }),
    makeStrategyMeta('FIRM_FAIR', 'Firm-but-Fair', 'Short punishment then forgive', () => {
      const s = baseState();
      return {
        punishUntil: 0,
        init() { Object.assign(this, s); this.punishUntil = 0; },
        move() { if (this.punishUntil > 0) { this.punishUntil--; return 'D'; } return 'C'; },
        receiveResult(my, opp) { this.myHistory.push(my); this.oppHistory.push(opp); if (opp === 'D') this.punishUntil = 2; }
      };
    }),
    makeStrategyMeta('ADAPTIVE', 'Adaptive', 'Adjust prob based on opp', () => {
      const s = baseState();
      return {
        probC: 0.8,
        init() { Object.assign(this, s); this.probC = 0.8; },
        move() { return rand(this.probC) ? 'C' : 'D'; },
        receiveResult(my, opp) {
          this.myHistory.push(my); this.oppHistory.push(opp);
          const o = this.oppHistory.slice(-10);
          if (!o.length) return;
          const defRate = o.filter(x => x === 'D').length / o.length;
          this.probC = clamp(1 - defRate * 1.2, 0.05, 0.95);
        }
      };
    }),
  ];

  /* ---------------------------
     Runtime containers
  ---------------------------*/
  let Strategies = [...BuiltInStrategies];
  let STRATEGY_MAP = {};
  function rebuildMapFromStrategies() { STRATEGY_MAP = {}; Strategies.forEach(s => { STRATEGY_MAP[s.id] = s; }); }
  rebuildMapFromStrategies();

  /* ---------------------------
     Local storage helpers
  ---------------------------*/
  function loadCustomStrategiesFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) { console.error('parse custom strategies', e); return []; }
  }
  function saveCustomStrategiesToStorage(list) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch (e) { console.error('save custom strategies', e); }
  }

  /* ---------------------------
     Create factory from user code (client-side evaluation)
  ---------------------------*/
  function makeFactoryFromUserCode(code) {
    if (!code || !code.trim()) return null;
    const trimmed = code.trim();
    try {
      try {
        const attempt = new Function('baseState', 'PAYOFF', `"use strict"; ${trimmed}; if (typeof strategyFactory === 'function') return strategyFactory; if (typeof factory === 'function') return factory; try { return (${trimmed}); } catch(e){ return null; }`);
        const possible = attempt(baseState, PAYOFF);
        if (typeof possible === 'function') return () => { const inst = possible(); if (inst && typeof inst.init === 'function') try { inst.init(); } catch (e) {} return inst; };
        if (possible && typeof possible === 'object') return () => { const c = Object.assign({}, possible); if (typeof c.init === 'function') try { c.init(); } catch (e) {} return c; };
      } catch (e) { console.warn('primary eval failed', e); }
      if (/^\{[\s\S]*\}$/.test(trimmed)) {
        const wrapped = `(function(){ const baseState = ${baseState.toString()}; return function(){ const s = baseState(); const obj = ${trimmed}; if (typeof obj.init === 'function') obj.init(); return obj; } })()`;
        const factory = (new Function('PAYOFF', `return ${wrapped}`))(PAYOFF);
        return factory;
      }
      try {
        const alt = new Function('baseState', 'PAYOFF', `"use strict"; return ( ${trimmed} )`);
        const got = alt(baseState, PAYOFF);
        if (typeof got === 'function') return () => { const inst = got(); if (typeof inst.init === 'function') try { inst.init(); } catch (e) {} return inst; };
        if (got && typeof got === 'object') return () => { const c = Object.assign({}, got); if (typeof c.init === 'function') try { c.init(); } catch (e) {} return c; };
      } catch (e) { console.warn('fallback eval failed', e); }
      return null;
    } catch (err) { console.error('makeFactoryFromUserCode', err); return null; }
  }

  /* ---------------------------
     Register server/local customs into runtime
  ---------------------------*/
  async function fetchServerStrategies() {
    const res = await fetch(STRATEGIES_API, { cache: 'no-store' });
    if (!res.ok) throw new Error('bad status ' + res.status);
    return await res.json();
  }

  async function registerCustomStrategiesIntoRuntime() {
    try {
      const serverList = await fetchServerStrategies();
      // Merge: builtins first, then server strategies not duplicating
      const merged = [...BuiltInStrategies];
      const seen = new Set(merged.map(s => s.id));
      serverList.forEach(s => {
        if (!seen.has(s.id)) {
          // If server provided code, try to create factory; if not, use a safe stub that defects
          if (s.code && s.code.trim()) {
            const factory = makeFactoryFromUserCode(s.code);
            if (factory) merged.push(makeStrategyMeta(s.id, s.name || s.id, s.description || '', factory));
            else merged.push(makeStrategyMeta(s.id, s.name || s.id, s.description || '', () => ({ init() {}, move() { return 'D'; }, receiveResult() {} })));
          } else {
            merged.push(makeStrategyMeta(s.id, s.name || s.id, s.description || '', () => ({ init() {}, move() { return 'D'; }, receiveResult() {} })));
          }
          seen.add(s.id);
        }
      });
      Strategies = merged;
      rebuildMapFromStrategies();
      return true;
    } catch (e) {
      // fallback to local storage customs
      const customs = loadCustomStrategiesFromStorage();
      Strategies = [...BuiltInStrategies];
      customs.forEach(meta => {
        const factory = makeFactoryFromUserCode(meta.code);
        if (!factory) return;
        Strategies.push(makeStrategyMeta(meta.id, meta.name || meta.id, meta.desc || '', factory));
      });
      rebuildMapFromStrategies();
      return false;
    }
  }

  /* ---------------------------
     Instantiate strategy object (Human support)
  ---------------------------*/
  let nextHumanMove = null;
  let waitingForHuman = false;
  function setHumanMove(m) { nextHumanMove = m; waitingForHuman = false; }

  function instStrategy(id) {
    if (id === 'Human') {
      return {
        id: 'Human', name: 'Human', desc: 'Human controlled',
        init() { this.myHistory = []; this.oppHistory = []; },
        move() {
          waitingForHuman = true;
          return new Promise(resolve => {
            const waiter = setInterval(() => {
              if (nextHumanMove !== null) {
                const m = nextHumanMove;
                nextHumanMove = null;
                clearInterval(waiter);
                resolve(m);
              }
            }, 50);
          });
        },
        receiveResult(my, opp) { this.myHistory.push(my); this.oppHistory.push(opp); }
      };
    }
    const meta = STRATEGY_MAP[id];
    if (!meta) throw new Error('Unknown strategy: ' + id);
    const s = meta.factory();
    if (!s || typeof s !== 'object') throw new Error('Factory for ' + id + ' did not return object');
    if (!Array.isArray(s.myHistory)) s.myHistory = [];
    if (!Array.isArray(s.oppHistory)) s.oppHistory = [];
    s.id = meta.id; s.name = meta.name; s.desc = meta.desc;
    if (typeof s.init === 'function') {
      try { s.init(); } catch (e) { console.warn('init failed for', id, e); }
      if (!Array.isArray(s.myHistory)) s.myHistory = [];
      if (!Array.isArray(s.oppHistory)) s.oppHistory = [];
    }
    return s;
  }

  /* ---------------------------
     Match runner
  ---------------------------*/
  async function runMatch(aId, bId, { rounds = 100, noise = 0 } = {}, { onStep = null, onComplete = null } = {}) {
    const A = instStrategy(aId);
    const B = instStrategy(bId);

    // Defensive: ensure essential state exists on instances
    [A, B].forEach(s => {
      if (!s || typeof s !== 'object') return;
      if (!Array.isArray(s.myHistory)) s.myHistory = [];
      if (!Array.isArray(s.oppHistory)) s.oppHistory = [];
      if (typeof s.init !== 'function') s.init = function () { };
    });

    const history = []; let scoreA = 0, scoreB = 0;
    for (let r = 1; r <= rounds; ++r) {
      const maybeA = (() => { try { return A.move(r); } catch (e) { console.warn('A.move threw', e); return 'C'; } })();
      const aMove = (maybeA instanceof Promise) ? await maybeA : maybeA;
      const aFinal = (Math.random() < noise) ? (aMove === 'C' ? 'D' : 'C') : aMove;

      const maybeB = (() => { try { return B.move(r); } catch (e) { console.warn('B.move threw', e); return 'C'; } })();
      const bMove = (maybeB instanceof Promise) ? await maybeB : maybeB;
      const bFinal = (Math.random() < noise) ? (bMove === 'C' ? 'D' : 'C') : bMove;

      const [pa, pb] = PAYOFF[`${aFinal},${bFinal}`] || [0, 0];
      scoreA += pa; scoreB += pb;

      history.push({ round: r, aMove: aFinal, bMove: bFinal, aScore: pa, bScore: pb, totalA: scoreA, totalB: scoreB });

      try { if (typeof A.receiveResult === 'function') A.receiveResult(aFinal, bFinal); } catch (e) { console.warn('A.receiveResult threw', e); }
      try { if (typeof B.receiveResult === 'function') B.receiveResult(bFinal, aFinal); } catch (e) { console.warn('B.receiveResult threw', e); }

      if (onStep) {
        try { onStep({ round: r, aMove: aFinal, bMove: bFinal, totalA: scoreA, totalB: scoreB }); } catch (e) { console.warn('onStep threw', e); }
      }
      if (r % 10 === 0) await new Promise(res => setTimeout(res, 1));
    }

    if (onComplete) {
      try { onComplete({ history, scoreA, scoreB }); } catch (e) { console.warn('onComplete threw', e); }
    }
    return { history, scoreA, scoreB };
  }

  /* ---------------------------
     Charting (Chart.js)
  ---------------------------*/
  let matchChart = null;
  function initChart() {
    const canvas = document.getElementById('score-chart');
    if (!canvas || typeof Chart === 'undefined') return;
    if (matchChart) matchChart.destroy();
    matchChart = new Chart(canvas.getContext('2d'), {
      type: 'line',
      data: { labels: [], datasets: [{ label: 'Player A', data: [], tension: 0.2, fill: false }, { label: 'Player B', data: [], tension: 0.2, fill: false }] },
      options: { responsive: true, maintainAspectRatio: false, scales: { x: { display: false }, y: { beginAtZero: true } } },
    });
  }
  function updateChart(round, totalA, totalB) {
    if (!matchChart) return;
    matchChart.data.labels.push(round);
    matchChart.data.datasets[0].data.push(totalA);
    matchChart.data.datasets[1].data.push(totalB);
    matchChart.update('none');
  }
  function resetChart() {
    if (!matchChart) return;
    matchChart.data.labels = []; matchChart.data.datasets[0].data = []; matchChart.data.datasets[1].data = []; matchChart.update();
  }

  /* ---------------------------
     UI helpers
  ---------------------------*/
  function renderHistoryItem(item) {
    const el = document.createElement('div');
    el.className = 'flex items-center gap-3 p-1 text-sm';
    const round = document.createElement('div'); round.className = 'text-xs text-slate-500 w-12'; round.textContent = `#${item.round}`;
    const aDot = document.createElement('div'); aDot.className = item.aMove === 'C' ? 'coop' : 'def'; aDot.textContent = `A: ${item.aMove}`;
    const bDot = document.createElement('div'); bDot.className = item.bMove === 'C' ? 'coop' : 'def'; bDot.textContent = `B: ${item.bMove}`;
    const scores = document.createElement('div'); scores.className = 'text-xs text-slate-500 ml-auto'; scores.textContent = `${item.totalA} — ${item.totalB}`;
    el.append(round, aDot, bDot, scores);
    return el;
  }

  /* ---------- Recent tournaments UI helpers ---------- */

  function renderTournamentItem(t) {
    const wrap = document.createElement('div');
    wrap.className = 'bg-white p-3 rounded shadow-sm';
    const date = new Date(t.date || Date.now()).toLocaleString();
    const title = t.name || `Tournament ${t.id || ''}`;
    const top = document.createElement('div');
    top.className = 'flex items-center justify-between';
    top.innerHTML = `<div class="font-semibold">${escapeHtml(title)}</div><div class="text-xs text-slate-500">${escapeHtml(date)}</div>`;

    const body = document.createElement('div');
    body.className = 'mt-2 text-sm text-slate-700';
    const winnerText = (t.winners && t.winners.length) ? t.winners.map(w => `${w.strategy} (${typeof w.score === 'number' ? w.score.toFixed(2) : w.score})`).join(', ') : (t.summaryText || 'No results');
    body.textContent = `Top: ${winnerText} — rounds: ${t.rounds || '-'} noise: ${t.noise ?? '-'}`;

    const actions = document.createElement('div');
    actions.className = 'mt-3 flex gap-2';
    const btn = document.createElement('button');
    btn.className = 'px-3 py-1 text-sm border rounded';
    btn.textContent = 'View';
    btn.addEventListener('click', () => {
      document.getElementById('tourney-results')?.scrollIntoView({ behavior: 'smooth' });
      if (typeof showTournamentDetail === 'function') showTournamentDetail(t);
    });
    actions.appendChild(btn);

    wrap.appendChild(top);
    wrap.appendChild(body);
    wrap.appendChild(actions);

    return wrap;
  }

  function escapeHtml(s) {
    if (s === null || s === undefined) return '';
    return String(s);
  }

  async function fetchRecentTournaments() {
    try {
      const res = await fetch(`${TOURNAMENTS_API}/recent`, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        return json;
      } else {
        console.warn('fetchRecentTournaments: server returned', res.status);
      }
    } catch (e) {
      console.warn('fetchRecentTournaments: network error', e);
    }

    try {
      const raw = localStorage.getItem(RECENT_TOURNEYS_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore */ }
    return [];
  }

  async function saveTournamentToServer(resultsObj) {
    try {
      const res = await fetch(TOURNAMENTS_API, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          // For demo use a placeholder. In production provide a real key or auth.
          'X-API-KEY': 'CHANGE_ME_IN_PROD'
        },
        body: JSON.stringify(resultsObj)
      });
      if (!res.ok) {
        const txt = await res.text();
        console.warn('Server save failed', res.status, txt);
        return null;
      }
      return await res.json();
    } catch (e) {
      console.warn('Network error saving tournament', e);
      return null;
    }
  }

  // ---------------------- Tournament detail viewer (modal) ----------------------
// Place this after renderTournamentItem() / escapeHtml() in app.js
function showTournamentDetail(t) {
  try {
    // remove any existing modal
    const prev = document.getElementById('tourney-modal');
    if (prev) prev.remove();

    // canonicalize some fields
    const id = t.id || `t-${Date.now()}`;
    const title = t.name || `Tournament ${id}`;
    const dateStr = new Date(t.date || Date.now()).toLocaleString();
    const rounds = (t.rounds ?? (t.config && t.config.rounds)) || '-';
    const noise = (t.noise ?? (t.config && t.config.noise)) ?? '-';
    const summary = t.summaryText || (t.results && (t.results.summary || '')) || '';
    const winners = t.winners || (t.results && t.results.leaderboard && t.results.leaderboard.slice(0, 5).map(x => ({ strategy: x.id || x.strategy, score: x.score || 0 }))) || [];

    // build modal shell
    const overlay = document.createElement('div');
    overlay.id = 'tourney-modal';
    overlay.className = 'fixed inset-0 z-50 flex items-center justify-center p-4';
    overlay.style.background = 'rgba(0,0,0,0.45)';

    const panel = document.createElement('div');
    panel.className = 'max-w-3xl w-full bg-white rounded-lg shadow-lg overflow-auto';
    panel.style.maxHeight = '80vh';

    // header
    const hdr = document.createElement('div');
    hdr.className = 'flex items-start justify-between p-4 border-b';
    hdr.innerHTML = `<div>
        <div class="text-lg font-semibold">${escapeHtml(title)}</div>
        <div class="text-xs text-slate-500">${escapeHtml(dateStr)} · rounds: ${escapeHtml(String(rounds))} · noise: ${escapeHtml(String(noise))}</div>
      </div>`;
    const closeBtn = document.createElement('button');
    closeBtn.className = 'ml-4 px-3 py-1 rounded border text-sm';
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', () => { overlay.remove(); document.body.style.overflow = ''; });
    hdr.appendChild(closeBtn);

    // body
    const body = document.createElement('div');
    body.className = 'p-4 space-y-4 text-sm text-slate-700';

    // summary / winners
    const summ = document.createElement('div');
    summ.className = 'space-y-2';
    const summTitle = document.createElement('div');
    summTitle.className = 'font-semibold';
    summTitle.textContent = 'Summary';
    const summText = document.createElement('div');
    summText.textContent = summary || 'No summary available.';
    summ.appendChild(summTitle);
    summ.appendChild(summText);

    const winnerBox = document.createElement('div');
    winnerBox.className = 'space-y-1';
    const wtitle = document.createElement('div'); wtitle.className = 'font-semibold'; wtitle.textContent = 'Top strategies';
    winnerBox.appendChild(wtitle);
    if (winners && winners.length) {
      const ul = document.createElement('ol');
      ul.className = 'list-decimal pl-5';
      winners.forEach(w => {
        const li = document.createElement('li');
        const scoreText = (typeof w.score === 'number') ? ` — ${w.score.toFixed ? w.score.toFixed(2) : w.score}` : (w.score ? ` — ${w.score}` : '');
        li.textContent = `${w.strategy || w.id || 'Unknown'}${scoreText}`;
        ul.appendChild(li);
      });
      winnerBox.appendChild(ul);
    } else {
      const no = document.createElement('div'); no.className = 'text-slate-500'; no.textContent = 'No winner data';
      winnerBox.appendChild(no);
    }

    // detailed leaderboard (if present)
    const detailSection = document.createElement('div');
    detailSection.className = 'space-y-2';
    const dtitle = document.createElement('div'); dtitle.className = 'font-semibold'; dtitle.textContent = 'Leaderboard / Participants';
    detailSection.appendChild(dtitle);

    const tableWrap = document.createElement('div');
    tableWrap.className = 'overflow-auto';
    const table = document.createElement('table');
    table.className = 'min-w-full text-left table-auto';
    const thead = document.createElement('thead');
    thead.innerHTML = '<tr class="text-xs text-slate-600"><th>#</th><th>Strategy</th><th>Score</th><th>Avg Coop</th></tr>';
    const tbody = document.createElement('tbody');

    // prefer t.results.leaderboard array, else try results.participants
    const rows = (t.results && (t.results.leaderboard || t.results.participants)) || [];
    if (rows && rows.length) {
      rows.forEach((r, i) => {
        const tr = document.createElement('tr');
        const name = (r.strategy || r.id || r.name || 'Unknown');
        const score = (typeof r.score === 'number') ? (r.score.toFixed ? r.score.toFixed(2) : r.score) : (r.score || '-');
        const coop = (typeof r.avgCoop === 'number') ? `${Math.round(r.avgCoop * 100)}%` : (r.avg_coop ? r.avg_coop : (r.coop ? `${Math.round((r.coop / (r.plays||1)) * 100)}%` : '-'));
        tr.innerHTML = `<td class="text-xs text-slate-500 pr-4">${i+1}</td><td>${escapeHtml(name)}</td><td>${escapeHtml(String(score))}</td><td>${escapeHtml(String(coop))}</td>`;
        tbody.appendChild(tr);
      });
    } else {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td colspan="4" class="text-slate-500">No leaderboard data available</td>`;
      tbody.appendChild(tr);
    }

    table.appendChild(thead);
    table.appendChild(tbody);
    tableWrap.appendChild(table);
    detailSection.appendChild(tableWrap);

    // CSV / raw data download if present
    const actions = document.createElement('div');
    actions.className = 'flex gap-2 items-center';
    if (t.results && (t.results.raw_csv || t.results.raw_csv_url)) {
      const csvBtn = document.createElement('button');
      csvBtn.className = 'px-3 py-1 border rounded text-sm';
      csvBtn.textContent = 'Download CSV';
      csvBtn.addEventListener('click', () => {
        // if raw string provided, download it, else open url
        if (t.results.raw_csv) {
          const blob = new Blob([t.results.raw_csv], { type: 'text/csv' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url; a.download = `tournament_${id}.csv`; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
        } else if (t.results.raw_csv_url) {
          window.open(t.results.raw_csv_url, '_blank');
        }
      });
      actions.appendChild(csvBtn);
    }

    // optional Open full JSON for debugging
    const jsonBtn = document.createElement('button');
    jsonBtn.className = 'px-3 py-1 border rounded text-sm';
    jsonBtn.textContent = 'Open JSON';
    jsonBtn.addEventListener('click', () => {
      const w = window.open('', '_blank');
      w.document.write(`<pre>${escapeHtml(JSON.stringify(t, null, 2))}</pre>`);
      w.document.title = `Tournament ${escapeHtml(String(id || ''))}`;
    });
    actions.appendChild(jsonBtn);

    body.appendChild(summ);
    body.appendChild(winnerBox);
    body.appendChild(detailSection);
    body.appendChild(actions);

    panel.appendChild(hdr);
    panel.appendChild(body);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    // lock body scroll while modal open
    document.body.style.overflow = 'hidden';

    // close on Esc
    function escHandler(ev) { if (ev.key === 'Escape') { overlay.remove(); document.body.style.overflow = ''; window.removeEventListener('keydown', escHandler); } }
    window.addEventListener('keydown', escHandler);
  } catch (err) {
    console.warn('showTournamentDetail error', err);
  }
}

// expose globally (so renderTournamentItem can call it)
window.showTournamentDetail = window.showTournamentDetail || showTournamentDetail;


  async function refreshRecentTournaments() {
    const container = document.getElementById('recent-tournaments');
    if (!container) return;
    container.innerHTML = '';
    const items = await fetchRecentTournaments();
    if (!items || items.length === 0) {
      const p = document.createElement('div');
      p.className = 'text-sm text-slate-600';
      p.textContent = 'No recent tournaments yet.';
      container.appendChild(p);
      return;
    }
    items.forEach(t => {
      const node = renderTournamentItem(t);
      container.appendChild(node);
    });
  }

  function persistTournamentLocally(t) {
    try {
      const key = RECENT_TOURNEYS_KEY;
      const raw = localStorage.getItem(key);
      const arr = raw ? JSON.parse(raw) : [];
      arr.unshift(t);
      const keep = arr.slice(0, 20);
      localStorage.setItem(key, JSON.stringify(keep));
    } catch (e) { console.warn('persistTournamentLocally error', e); }
  }

  function pushCompletedTournamentToUI(t) {
    try {
      const container = document.getElementById('recent-tournaments');
      if (container) {
        const node = renderTournamentItem(t);
        container.insertBefore(node, container.firstChild);
        while (container.children.length > 20) container.removeChild(container.lastChild);
      }
      persistTournamentLocally(t);
    } catch (e) {
      console.warn('pushCompletedTournamentToUI error', e);
    }
  }

  /* ---------------------------
     UI: populate selects & gallery
  ---------------------------*/
  function populateStrategySelects() {
    const selectors = [$('#quick-strategy-select'), $('#player-b'), $('#human-strategy-autoplay')].filter(Boolean);
    selectors.forEach(sel => {
      sel.innerHTML = '';
      Strategies.forEach(meta => {
        const opt = document.createElement('option'); opt.value = meta.id; opt.textContent = meta.name; sel.appendChild(opt);
      });
    });
    const tourneySel = $('#tourney-strategies');
    if (tourneySel) {
      tourneySel.innerHTML = '';
      Strategies.forEach(meta => {
        const opt = document.createElement('option'); opt.value = meta.id; opt.textContent = meta.name; tourneySel.appendChild(opt);
      });
    }
  }

  function populateStrategyTrack() {
    const track = document.getElementById('strategy-track');
    const tmpl = document.getElementById('strategy-card-template');
    if (!track || !tmpl) return;
    track.innerHTML = '';

    Strategies.forEach(meta => {
      const frag = tmpl.content.cloneNode(true);
      const nameEl = frag.querySelector('.strategy-name');
      const descEl = frag.querySelector('.strategy-desc');
      const typeEl = frag.querySelector('.strategy-type');
      const playBtn = frag.querySelector('.btn-play');
      const matchBtn = frag.querySelector('.btn-match');

      if (nameEl) nameEl.textContent = meta.name;
      if (descEl) descEl.textContent = meta.desc || '';
      if (typeEl) typeEl.textContent = meta.id;

      if (playBtn) { playBtn.dataset.strategyId = meta.id; playBtn.style.pointerEvents = 'auto'; playBtn.style.zIndex = 30; }
      if (matchBtn) { matchBtn.dataset.strategyId = meta.id; matchBtn.style.pointerEvents = 'auto'; matchBtn.style.zIndex = 30; }

      if (playBtn) {
        playBtn.addEventListener('click', async (e) => {
          try {
            e.preventDefault();
            const card = playBtn.closest('.strategy-card');
            if (card && typeof card.scrollIntoView === 'function') {
              card.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              await new Promise(r => setTimeout(r, 160));
            }
            const playerA = document.querySelector('#player-a');
            const playerB = document.querySelector('#player-b');
            const roundsEl = document.querySelector('#match-length');
            if (playerA) playerA.value = 'Human';
            if (playerB) playerB.value = meta.id;
            if (roundsEl) roundsEl.value = 100;
            document.getElementById('play')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            document.querySelector('#btn-cooperate')?.focus();
          } catch (err) {
            console.warn('Play button handler error for', meta.id, err);
          }
        });
      }

      if (matchBtn) {
        matchBtn.addEventListener('click', async (e) => {
          try {
            e.preventDefault();
            const card = matchBtn.closest('.strategy-card');
            if (card && typeof card.scrollIntoView === 'function') {
              card.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              await new Promise(r => setTimeout(r, 160));
            }
            const playerA = document.querySelector('#player-a');
            const playerB = document.querySelector('#player-b');
            const roundsEl = document.querySelector('#match-length');
            if (playerA) playerA.value = meta.id;
            if (playerB) playerB.value = 'TFT';
            if (roundsEl) roundsEl.value = 200;
            document.getElementById('play')?.scrollIntoView({ behavior: 'smooth' });

            await new Promise(r => setTimeout(r, 260));

            if (window.AT && typeof window.AT.startMatchUI === 'function') {
              window.AT.startMatchUI({
                aId: meta.id,
                bId: 'TFT',
                rounds: parseInt($('#match-length').value || 200),
                noise: parseFloat($('#match-noise').value || 0)
              });
            } else {
              document.getElementById('start-match')?.click();
            }
          } catch (err) {
            console.error('Match handler error:', err);
          }
        });
      }

      const customs = loadCustomStrategiesFromStorage();
      const isLocalCustom = customs.some(s => s.id === meta.id);
      const isCustom = isLocalCustom || (!BuiltInStrategies.some(b => b.id === meta.id) && meta.id !== 'Human');

      if (isCustom) {
        const controlContainer = frag.querySelector('.mt-auto .flex') || null;
        if (controlContainer) {
          const edit = document.createElement('button'); edit.className = 'text-xs px-2 py-1 border rounded'; edit.textContent = 'Edit';
          edit.addEventListener('click', async () => {
            let found = null;
            try {
              const res = await fetch(`${STRATEGIES_API}/${meta.id}`);
              if (res.ok) { const json = await res.json(); found = { id: json.id, name: json.name, desc: json.description || '', code: json.code || '', lang: json.lang || 'js' }; }
            } catch (e) {}
            if (!found) {
              const local = loadCustomStrategiesFromStorage(); found = local.find(s => s.id === meta.id);
            }
            if (!found) return alert('Could not locate strategy data to edit.');
            $('#cs-id').value = found.id; $('#cs-name').value = found.name || found.id; $('#cs-desc').value = found.desc || ''; $('#cs-lang').value = found.lang || 'js'; $('#cs-code').value = found.code || '';
            document.getElementById('create-strategy')?.scrollIntoView({ behavior: 'smooth' });
          });

          const del = document.createElement('button'); del.className = 'text-xs px-2 py-1 border rounded bg-red-50 text-red-600'; del.textContent = 'Delete';
          del.addEventListener('click', async () => {
            if (!confirm(`Delete custom strategy "${meta.id}"? This cannot be undone.`)) return;
            let didServer = false;
            try {
              const key = prompt('Admin key to DELETE on server (leave blank to skip server):');
              if (key) {
                const res = await fetch(`${STRATEGIES_API}/${meta.id}`, { method: 'DELETE', headers: { 'X-API-KEY': key } });
                if (!res.ok) throw new Error('Server delete failed: ' + res.status);
                didServer = true;
              }
            } catch (e) {
              console.warn('Server delete failed, falling back to localStorage', e);
            }
            if (!didServer) {
              const stored = loadCustomStrategiesFromStorage();
              const filtered = stored.filter(s => s.id !== meta.id);
              saveCustomStrategiesToStorage(filtered);
            }
            await registerCustomStrategiesIntoRuntime();
            populateStrategySelects();
            populateStrategyTrack();
            alert('Deleted ' + meta.id);
          });

          controlContainer.appendChild(edit); controlContainer.appendChild(del);
        }
      }

      track.appendChild(frag);
    });

    document.dispatchEvent(new Event('strategyCardsInjected'));
  }

  /* ---------------------------
     Quick play wiring
  ---------------------------*/
  function wireQuickPlayForm() {
    const form = $('#quick-play-form'); if (!form) return;
    form.addEventListener('submit', e => {
      e.preventDefault();
      const opponent = $('#quick-strategy-select').value;
      const rounds = parseInt($('#quick-rounds').value, 10) || 50;
      $('#player-a').value = 'Human'; $('#player-b').value = opponent; $('#match-length').value = rounds; $('#match-noise').value = 0; $('#play').scrollIntoView({ behavior: 'smooth' });
    });
    $('#btn-live-play')?.addEventListener('click', () => {
      $('#player-a').value = 'Human'; $('#player-b').value = $('#quick-strategy-select').value; $('#play').scrollIntoView({ behavior: 'smooth' });
    });
  }

  /* ---------------------------
     Play controls
  ---------------------------*/
  function wirePlayControls() {
    $('#start-match')?.addEventListener('click', async () => {
      const aId = $('#player-a').value; const bId = $('#player-b').value; const rounds = parseInt($('#match-length').value, 10) || 100; const noise = parseFloat($('#match-noise').value) || 0;
      initChart(); await startMatchUI({ aId, bId, rounds, noise });
    });
    $('#step-match')?.addEventListener('click', async () => {
      const aId = $('#player-a').value; const bId = $('#player-b').value; const noise = parseFloat($('#match-noise').value) || 0;
      initChart(); await startMatchUI({ aId, bId, rounds: 1, noise });
    });
    $('#stop-match')?.addEventListener('click', () => { currentMatch.running = false; console.warn('Stop requested (best-effort).'); });
    $('#export-csv')?.addEventListener('click', () => {
      if (!window._lastMatchHistory || !window._lastMatchHistory.length) { alert('No history to export. Run a match first.'); return; }
      const rows = [['round', 'playerA', 'playerB', 'scoreA', 'scoreB']];
      window._lastMatchHistory.forEach(h => rows.push([h.round, h.aMove, h.bMove, h.totalA, h.totalB]));
      const csv = rows.map(r => r.join(',')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `match_${Date.now()}.csv`; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    });
  }

  /* ---------------------------
     Human controls + keyboard
  ---------------------------*/
  function wireHumanControls() {
    $('#btn-cooperate')?.addEventListener('click', () => setHumanMove('C'));
    $('#btn-defect')?.addEventListener('click', () => setHumanMove('D'));
    window.addEventListener('keydown', (ev) => { if (ev.key === 'c' || ev.key === 'C') setHumanMove('C'); if (ev.key === 'd' || ev.key === 'D') setHumanMove('D'); });
  }

  /* ---------------------------
     Tournament runner & controls
  ---------------------------*/
  async function runTournament(strategies, { rounds = 200, reps = 1, noise = 0 } = {}, onProgress = null) {
    const results = {}; strategies.forEach(s => results[s] = { score: 0, coop: 0, plays: 0 });
    const pairs = [];
    for (let i = 0; i < strategies.length; ++i) for (let j = i; j < strategies.length; ++j) pairs.push([strategies[i], strategies[j]]);
    let done = 0, total = pairs.length * reps;
    for (const [A, B] of pairs) {
      for (let r = 0; r < reps; ++r) {
        const { history, scoreA, scoreB } = await runMatch(A, B, { rounds, noise }, { onStep: null, onComplete: null });
        results[A].score += scoreA; results[B].score += scoreB;
        const coopA = history.filter(h => h.aMove === 'C').length; const coopB = history.filter(h => h.bMove === 'C').length;
        results[A].coop += coopA; results[B].coop += coopB; results[A].plays += rounds; results[B].plays += rounds;
        done++; if (onProgress) onProgress({ done, total, last: { A, B, scoreA, scoreB } }); await new Promise(res => setTimeout(res, 5));
      }
    }
    const leaderboard = Object.entries(results).map(([id, stat]) => ({ id, score: stat.score, avgCoop: (stat.coop / stat.plays) || 0 })).sort((a, b) => b.score - a.score);
    return { results, leaderboard };
  }

  async function postTournamentResults(payload) {
    try {
      const saved = await saveTournamentToServer(payload);
      if (saved) {
        // server returned canonical saved object
        pushCompletedTournamentToUI({
          id: saved.id || `server-${Date.now()}`,
          name: saved.name || payload.name,
          date: saved.date || new Date().toISOString(),
          winners: (saved.results && saved.results.leaderboard) ? saved.results.leaderboard.slice(0,3).map(x=>({strategy:x.id, score:x.score})) : [],
          rounds: payload.config?.rounds || payload.rounds,
          noise: payload.config?.noise ?? payload.noise,
          summaryText: saved.results?.summary || ''
        });
        // refresh canonical list from server
        await refreshRecentTournaments();
        return saved;
      } else {
        // server save failed: persist local copy and UI
        const localObj = {
          id: `local-${Date.now()}`,
          name: payload.name || `Tournament ${new Date().toISOString()}`,
          date: new Date().toISOString(),
          winners: (payload.results && payload.results.leaderboard) ? payload.results.leaderboard.slice(0,3).map(x=>({strategy:x.id, score:x.score})) : [],
          rounds: payload.config?.rounds || payload.rounds,
          noise: payload.config?.noise ?? payload.noise,
          summaryText: payload.results?.summary || ''
        };
        pushCompletedTournamentToUI(localObj);
        return null;
      }
    } catch (e) {
      console.warn('postTournamentResults error', e);
      return null;
    }
  }

  function wireTournamentControls() {
    $('#start-tourney')?.addEventListener('click', async (ev) => {
      ev.preventDefault();
      const sel = $('#tourney-strategies'); const selected = Array.from(sel.selectedOptions).map(o => o.value);
      if (!selected.length) { alert('Select at least one strategy.'); return; }
      const rounds = parseInt($('#tourney-rounds').value, 10) || 200; const reps = parseInt($('#tourney-reps').value, 10) || 1; const noise = parseFloat($('#tourney-noise').value) || 0;
      $('#leaderboard-table tbody').innerHTML = `<tr><td colspan="5">Running tournament...</td></tr>`;
      const onProgress = ({ done, total, last }) => { $('#leaderboard-table tbody').innerHTML = `<tr><td colspan="5">Progress: ${done}/${total} — last: ${last.A} vs ${last.B} (${last.scoreA}-${last.scoreB})</td></tr>`; };
      const { leaderboard } = await runTournament(selected, { rounds, reps, noise }, onProgress);
      const tbody = $('#leaderboard-table tbody'); tbody.innerHTML = '';
      leaderboard.forEach((row, idx) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td>${idx + 1}</td><td>${STRATEGY_MAP[row.id].name}</td><td>${row.score}</td><td>${Math.round(row.avgCoop * 100)}%</td><td><button class="btn btn-xs btn-outline" data-id="${row.id}">Details</button></td>`;
        tbody.appendChild(tr);
      });
      const payload = { name: `Tournament ${new Date().toISOString()}`, config: { rounds, reps, noise, strategies: selected }, results: { leaderboard } };
      // Save and update UI (server then local fallback)
      postTournamentResults(payload).catch(() => {});
    });
  }

  /* ---------------------------
     Slider controls
  ---------------------------*/
  function wireSliderControls() {
    const track = document.getElementById('strategy-track'); const slider = document.getElementById('strategy-slider'); const prev = document.getElementById('slider-prev'); const next = document.getElementById('slider-next');
    if (!track || !slider) return;
    function updateControls() { const needs = track.scrollWidth > slider.clientWidth + 10; if (prev) prev.style.display = needs ? 'inline-flex' : 'none'; if (next) next.style.display = needs ? 'inline-flex' : 'none'; }
    updateControls(); window.addEventListener('resize', updateControls);
    const computeCardWidth = () => { const first = track.firstElementChild; if (!first) return 300; const style = getComputedStyle(track); const gap = parseInt(style.gap || style.columnGap || '16') || 16; return Math.round(first.getBoundingClientRect().width + gap); };
    prev?.addEventListener('click', () => slider.scrollBy({ left: -computeCardWidth() * 2, behavior: 'smooth' }));
    next?.addEventListener('click', () => slider.scrollBy({ left: computeCardWidth() * 2, behavior: 'smooth' }));
    slider?.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') slider.scrollBy({ left: -computeCardWidth(), behavior: 'smooth' }); if (e.key === 'ArrowRight') slider.scrollBy({ left: computeCardWidth(), behavior: 'smooth' }); });
    let isDown = false, startX = 0, scrollLeft = 0;
    slider.addEventListener('pointerdown', (e) => { isDown = true; slider.classList.add('cursor-grabbing'); startX = e.pageX - slider.offsetLeft; scrollLeft = slider.scrollLeft; slider.setPointerCapture(e.pointerId); });
    slider.addEventListener('pointerup', (e) => { isDown = false; slider.classList.remove('cursor-grabbing'); try { slider.releasePointerCapture(e.pointerId); } catch (e) { } });
    slider.addEventListener('pointerleave', () => { isDown = false; slider.classList.remove('cursor-grabbing'); });
    slider.addEventListener('pointermove', (e) => { if (!isDown) return; e.preventDefault(); const x = e.pageX - slider.offsetLeft; const walk = (x - startX) * 1; slider.scrollLeft = scrollLeft - walk; });
    document.addEventListener('strategyCardsInjected', () => updateControls());
  }

  /* ---------------------------
     Create Strategy UI wiring (server-first, fallback local)
  ---------------------------*/
  function wireCreateStrategyUI() {
    const btnSave = $('#cs-save'); const btnRun = $('#cs-run'); const btnImport = $('#cs-import'); const btnExport = $('#cs-export'); const out = $('#cs-output');
    function getFormData() { return { id: ($('#cs-id').value || '').trim(), name: ($('#cs-name').value || '').trim(), desc: ($('#cs-desc').value || '').trim(), lang: ($('#cs-lang').value || 'js'), code: ($('#cs-code').value || '').trim() }; }
    async function serverCreateStrategy(data, adminKey) {
      return await fetch(STRATEGIES_API, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(adminKey ? { 'X-API-KEY': adminKey } : {}) }, body: JSON.stringify({ id: data.id, name: data.name, description: data.desc, code: data.code, lang: data.lang }) });
    }
    async function serverUpdateStrategy(id, data, adminKey) {
      return await fetch(`${STRATEGIES_API}/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...(adminKey ? { 'X-API-KEY': adminKey } : {}) }, body: JSON.stringify({ name: data.name, description: data.desc, code: data.code, lang: data.lang }) });
    }

    btnSave?.addEventListener('click', async () => {
      out.textContent = ''; const data = getFormData();
      if (!data.id) { out.textContent = 'Strategy id is required.'; return; } if (!/^[A-Za-z0-9_\-]+$/.test(data.id)) { out.textContent = 'Invalid id.'; return; } if (!data.name) { out.textContent = 'Name required.'; return; } if (!data.code) { out.textContent = 'Code cannot be empty.'; return; }
      const factory = makeFactoryFromUserCode(data.code); if (!factory) { out.textContent = 'Validation failed.'; return; }
      let serverOk = false;
      try {
        const adminKey = prompt('Enter ADMIN_KEY to save to backend (leave blank to save locally):');
        if (adminKey) {
          const existing = await fetch(`${STRATEGIES_API}/${data.id}`);
          if (existing.ok) {
            const res = await serverUpdateStrategy(data.id, data, adminKey); if (!res.ok) throw new Error('Update failed ' + res.status); serverOk = true;
          } else {
            const res = await serverCreateStrategy(data, adminKey); if (!res.ok) throw new Error('Create failed ' + res.status); serverOk = true;
          }
        }
      } catch (e) { console.warn('Server save failed, falling back to localStorage', e); }
      if (!serverOk) {
        const stored = loadCustomStrategiesFromStorage();
        const filtered = stored.filter(s => s.id !== data.id);
        filtered.push({ id: data.id, name: data.name, desc: data.desc, lang: data.lang, code: data.code });
        saveCustomStrategiesToStorage(filtered);
      }
      await registerCustomStrategiesIntoRuntime();
      populateStrategySelects(); populateStrategyTrack();
      out.textContent = `Saved ${data.id} ${serverOk ? '(server)' : '(local)'}.`;
    });

    btnRun?.addEventListener('click', async () => {
      out.textContent = ''; const data = getFormData(); if (!data.id || !data.code) { out.textContent = 'Provide id and code.'; return; }
      const factory = makeFactoryFromUserCode(data.code); if (!factory) { out.textContent = 'Validation failed.'; return; }
      out.textContent = 'Running quick tests...'; const testOpps = ['AllC', 'AllD', 'TFT']; const results = [];
      for (const opp of testOpps) {
        try {
          const A = (() => { const inst = factory(); if (inst && typeof inst.init === 'function') try { inst.init(); } catch (e) { } return inst; })();
          const B = instStrategy(opp);
          let scoreA = 0, scoreB = 0; const rounds = 30;
          for (let r = 1; r <= rounds; ++r) {
            const maybeA = A.move(r); const maybeB = B.move(r);
            const aMove = (maybeA instanceof Promise) ? await maybeA : maybeA; const bMove = (maybeB instanceof Promise) ? await maybeB : maybeB;
            const [pa, pb] = PAYOFF[`${aMove},${bMove}`] || [0, 0];
            scoreA += pa; scoreB += pb;
            if (typeof A.receiveResult === 'function') A.receiveResult(aMove, bMove); if (typeof B.receiveResult === 'function') B.receiveResult(bMove, aMove);
          }
          results.push({ opp, scoreA, scoreB });
        } catch (e) { results.push({ opp, error: String(e) }); }
      }
      out.innerHTML = `<div class="font-semibold">Quick test results (30 rounds)</div>`;
      results.forEach(r => { if (r.error) out.innerHTML += `<div>${r.opp}: ERROR — ${r.error}</div>`; else out.innerHTML += `<div>${r.opp}: Your ${r.scoreA} — Opp ${r.scoreB}</div>`; });
    });

    btnExport?.addEventListener('click', () => {
      const data = getFormData(); if (!data.id) { out.textContent = 'Provide id to export.'; return; }
      const payload = { id: data.id, name: data.name, desc: data.desc, lang: data.lang, code: data.code };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `${data.id}.axelrod.json`; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url); out.textContent = `Exported ${data.id}.`;
    });

    btnImport?.addEventListener('click', () => {
      const pasted = prompt('Paste the strategy JSON (id, name, desc, code):'); if (!pasted) return;
      try { const obj = JSON.parse(pasted); if (!obj.id || !obj.code) throw new Error('Missing id/code'); $('#cs-id').value = obj.id; $('#cs-name').value = obj.name || obj.id; $('#cs-desc').value = obj.desc || ''; $('#cs-lang').value = obj.lang || 'js'; $('#cs-code').value = obj.code || ''; out.textContent = `Imported ${obj.id} into form.`; } catch (e) { out.textContent = 'Import failed: ' + String(e); }
    });
  }

  /* ---------------------------
     Match UI runner & helpers
  ---------------------------*/
  let currentMatch = { running: false };
  async function startMatchUI({ aId, bId, rounds = 100, noise = 0 }) {
    if (currentMatch.running) return;
    currentMatch.running = true;
    resetChart(); $('#history-list').innerHTML = ''; $('#score-a').textContent = '0'; $('#score-b').textContent = '0'; $('#current-round').textContent = '0'; $('#coop-rate').textContent = '0%'; window._lastMatchHistory = [];
    const onStep = ({ round, aMove, bMove, totalA, totalB }) => {
      $('#current-round').textContent = round; $('#score-a').textContent = totalA; $('#score-b').textContent = totalB;
      const item = { round, aMove, bMove, totalA, totalB }; $('#history-list').appendChild(renderHistoryItem(item)); window._lastMatchHistory.push(item);
      const coopCount = $$('#history-list .coop').length; const totalMoves = window._lastMatchHistory.length * 2; $('#coop-rate').textContent = `${Math.round((coopCount / Math.max(totalMoves, 1)) * 100) || 0}%`;
      updateChart(round, totalA, totalB);
    };
    try { await runMatch(aId, bId, { rounds, noise }, { onStep, onComplete: () => { currentMatch.running = false; } }); } catch (e) { console.error('Match error', e); } finally { currentMatch.running = false; }
  }

  /* ---------------------------
     Slider wiring and pointer drag
  ---------------------------*/
  function wireSliderControlsInit() {
    wireSliderControls();
  }

  /* ---------------------------
     Delegated gallery handler (NO auto-scroll) - single robust handler
     This captures pointerdown & click in capture phase so it runs before other blockers.
  ---------------------------*/
  (function installGalleryDelegatedHandler_NoAutoScroll() {
    try {
      if (window.__axelrod_gallery_delegated_installed) {
        document.removeEventListener('pointerdown', window.__axelrod_gallery_delegated_installed, true);
        document.removeEventListener('click', window.__axelrod_gallery_delegated_installed, true);
        window.__axelrod_gallery_delegated_installed = null;
      }

      const delegated = async function (ev) {
        const t = ev.target;
        const btn = t && t.closest && t.closest('.btn-play, .btn-match');
        if (!btn) return;
        // Run in capture phase -> prevent other handlers from stealing event
        try { ev.preventDefault(); ev.stopPropagation(); } catch (e) {}

        const card = btn.closest && btn.closest('.strategy-card');
        const id =
          btn.dataset.strategyId ||
          (card && (card.querySelector('.strategy-type')?.textContent || '').trim()) ||
          (card && (card.querySelector('.strategy-name')?.textContent || '').trim()?.replace(/\s+/g, ''));

        if (!id) {
          console.warn('Gallery handler: could not determine strategy id for clicked button', btn);
          return;
        }

        const playerAEl = document.querySelector('#player-a');
        const playerBEl = document.querySelector('#player-b');
        const roundsEl = document.querySelector('#match-length');
        const noiseEl = document.querySelector('#match-noise');

        if (btn.classList.contains('btn-play')) {
          if (playerAEl) playerAEl.value = 'Human';
          if (playerBEl) playerBEl.value = id;
          if (roundsEl) roundsEl.value = 100;
          if (noiseEl) noiseEl.value = 0;
          console.log('Play (no-scroll): Human vs', id);
          return;
        }

        if (btn.classList.contains('btn-match')) {
          if (playerAEl) playerAEl.value = id;
          if (playerBEl && (!playerBEl.value || playerBEl.value === '')) playerBEl.value = 'TFT';
          // enforce TFT as opponent (change if you want)
          if (playerBEl) playerBEl.value = 'TFT';
          if (roundsEl) roundsEl.value = 200;
          if (noiseEl) noiseEl.value = 0;

          await new Promise(r => setTimeout(r, 260));

          try {
            const chosenB = playerBEl ? playerBEl.value : 'TFT';
            if (window.AT && typeof window.AT.startMatchUI === 'function') {
              window.AT.startMatchUI({
                aId: id,
                bId: chosenB,
                rounds: parseInt(roundsEl?.value || 200, 10),
                noise: parseFloat(noiseEl?.value || 0) || 0
              });
              console.log('Match (no-scroll): started', id, 'vs', chosenB);
            } else {
              document.getElementById('start-match')?.click();
              console.log('Match (no-scroll): fallback start-click for', id);
            }
          } catch (err) {
            console.error('Match (no-scroll) start failed for', id, err);
            alert('Failed to start match for ' + id + '. See console for details.');
          }
        }
      };

      document.addEventListener('pointerdown', delegated, true);
      document.addEventListener('click', delegated, true);
      window.__axelrod_gallery_delegated_installed = delegated;
      console.log('Gallery delegated handler (no auto-scroll) installed.');
    } catch (e) {
      console.warn('Failed to install gallery delegated handler (no auto-scroll):', e);
    }
  })();

  /* ---------------------------
     Init
  ---------------------------*/
  async function init() {
    await registerCustomStrategiesIntoRuntime();
    populateStrategySelects();
    populateStrategyTrack();
    wireQuickPlayForm();
    wirePlayControls();
    wireHumanControls();
    wireTournamentControls();
    wireSliderControlsInit();
    wireCreateStrategyUI();
    initChart();
    document.addEventListener('strategyCardsInjected', () => populateStrategySelects());
    // Load recent tournaments on start
    try { await refreshRecentTournaments(); } catch (e) { console.warn('refreshRecentTournaments failed on init', e); }
    console.log('app.js initialized; strategies loaded:', Strategies.map(s => s.id).join(', '));
    // expose runtime references
    window.AT = window.AT || {};
    window.AT.BuiltInStrategies = BuiltInStrategies;
    window.AT.Strategies = Strategies;
    window.AT.STRATEGY_MAP = STRATEGY_MAP;
    window.AT.makeFactoryFromUserCode = makeFactoryFromUserCode;
    window.AT.rebuildMapFromStrategies = rebuildMapFromStrategies;
    window.AT.runMatch = runMatch;
    window.AT.startMatchUI = startMatchUI;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

})(); // end module
