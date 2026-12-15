import { runState } from './logic.js';

const SYNC_KEY = 'swiggy_gatehub_sync_v1';
const root = document.getElementById('root');

const MAP_PINS = {
  gate: { label: 'NMIMS Main Gate', q: 'NMIMS+University+Jadcherla+Telangana', z: 14 },
  four: { label: 'Four Seasons', q: 'Four+Seasons+Restaurant+Jadcherla+Telangana', z: 15 },
  pista: { label: 'Pista House', q: 'Pista+House+Jadcherla+Telangana', z: 15 },
  route: { label: 'Full 11 km Route', q: 'Jadcherla+to+NMIMS+University+Jadcherla+Telangana', z: 12 },
};

const state = {
  tab: 'duty', // duty | earnings | batches | more | notifications | profile
  backTo: null, // remembers where user came from (e.g. 'more') for the ← Back bar
  selectedDay: 6, // 0..6 (Today highlighted by default; hover or click any day!)
  rideOffset: 0, // subtle dynamic live scooter movement while en route
  online: true,
  mapFocus: 'gate',
  slotId: 'latenight',
  stops: { '1234390': false, '1385917': false },
  loadedBays: {}, // individual tap-to-load bay state
  loaded: false,
  scanning: false,
  splash: true,
  etaSec: 23 * 60 + 48,
  studentSync: null,
  notifications: [
    { id: 'n1', icon: '🔥', title: 'Campus Gate-Hub Batch Assigned', body: 'NMIMS 10:15 PM Locker drop ready · 2 clustered pickups in Jadcherla (400m apart).', time: '2m ago', unread: true, go: 'duty' },
    { id: 'n2', icon: '🔒', title: 'Heated Locker Bays Pre-Warmed (65°C)', body: 'NMIMS Main Gate outside-wall bays B1–B12 are online and ready for Master QR scan.', time: '8m ago', unread: true, go: 'duty' },
    { id: 'n3', icon: '💸', title: '₹144 Instant Payout Credited', body: '7:30 PM NMIMS Campus Batch (9 orders) settled to your UPI wallet.', time: '2h ago', unread: false, go: 'earnings' },
    { id: 'n4', icon: '🏆', title: 'Campus Batch Streak Bonus Unlocked', body: 'Complete 1 more zero-wait locker drop tonight for +₹50 streak incentive.', time: '5h ago', unread: false, go: 'batches' },
  ],
};
let data;

const ICONS = {
  home: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5z"/></svg>`,
  tag: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.6 11.4l-8-8A2 2 0 0 0 11.2 3H5a2 2 0 0 0-2 2v6.2a2 2 0 0 0 .6 1.4l8 8a2 2 0 0 0 2.8 0l6.2-6.2a2 2 0 0 0 0-2.8z"/><circle cx="7.5" cy="7.5" r="1.5" fill="currentColor"/></svg>`,
  locker: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M4 12h16M12 3v18M8 7.5h.01M16 7.5h.01M8 16.5h.01M16 16.5h.01"/></svg>`,
  menu: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h10"/></svg>`,
  bell: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`,
  user: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6"/></svg>`,
  swiggyPin: `<svg width="28" height="28" viewBox="0 0 36 36" fill="none"><rect width="36" height="36" rx="9" fill="#ff5200"/><path d="M18 5C12.5 5 8.5 9.1 8.5 14.5c0 5.3 4.8 10.6 8.4 15.4.5.7 1.7.7 2.2 0 3.6-4.8 8.4-10.1 8.4-15.4C27.5 9.1 23.5 5 18 5z" fill="#fff"/><path d="M27.6 14.3c-2.1.7-5.3 1-8.3 1-1.1 0-1.6-.6-1.6-1.6V9.5c0-.5.4-.9.9-.9s.9.4.9.9v3.6c0 .3.2.5.5.5 2.5 0 5.5-.3 7.6-1.1v1.8z" fill="#ff5200"/><path d="M10.4 20.8h6.7c1.2 0 2 .8 2 2v3.1c0 .5-.4.9-.9.9s-.9-.4-.9-.9v-2.7c0-.3-.3-.6-.6-.6h-5.4l-.9-1.8z" fill="#ff5200"/></svg>`,
};

function readSync() {
  try {
    const raw = localStorage.getItem(SYNC_KEY);
    const s = raw ? JSON.parse(raw) : {};
    const poolRaw = localStorage.getItem('swiggy_gatehub_pool_v1');
    if (poolRaw) s.pool = JSON.parse(poolRaw);
    state.studentSync = s;
    if (s.pool?.slotId) state.slotId = s.pool.slotId;
    else if (s.slotId) state.slotId = s.slotId;
    if (typeof s.riderLoaded === 'boolean') state.loaded = s.riderLoaded;
  } catch { /* ignore */ }
}

function writeSync(patch) {
  try {
    const cur = JSON.parse(localStorage.getItem(SYNC_KEY) || '{}');
    const next = {
      ...cur,
      stops: state.stops,
      loadedBays: state.loadedBays,
      riderLoaded: state.loaded,
      riderScanning: state.scanning,
      driverTab: state.tab,
      slotId: state.slotId,
      ...patch,
      updatedAt: Date.now(),
    };
    localStorage.setItem(SYNC_KEY, JSON.stringify(next));
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'gatehub_sync', payload: next }, '*');
    }
  } catch { /* ignore */ }
}

const activeSlot = () => (data.slots ?? []).find((s) => s.id === state.slotId) ?? data.slots[2];
const fmtEta = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

function splashScreen() {
  if (!state.splash) return '';
  return `<div class="splash" id="splash" data-act="skip-splash">
    <div class="sp-nav">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="#fff"><path d="M21 3L3 10.5l7.2 2.8L13 20.5 21 3z"/></svg>
    </div>
    <div class="sp-title">Swiggy Delivery Partner</div>
    <div class="sp-sub">Jadcherla ↔ NMIMS Campus Gate-Hub<br>Scheduled Campus Batch Zone</div>
    <svg class="sp-mark" width="164" height="220" viewBox="0 0 180 240" fill="none">
      <path d="M90 10C43 10 10 45 10 92c0 46 42 92 73 134 3.5 4.8 10.5 4.8 14 0 31-42 73-88 73-134 0-47-33-82-80-82z" fill="#fff"/>
      <path d="M172 90c-18 6-46 9-72 9-9 0-14-5-14-14V48c0-4 3.5-7.5 7.5-7.5s7.5 3.5 7.5 7.5v32c0 2.5 2 4.5 4.5 4.5 22 0 48-3 66.5-9.5V90z" fill="#ff5200"/>
      <path d="M24 147h58c10 0 17 7 17 17v28c0 4-3.5 7.5-7.5 7.5S84 196 84 192v-24c0-3-2.5-5.5-5.5-5.5H31l-7-15.5z" fill="#ff5200"/>
    </svg>
  </div>`;
}

function render() {
  const slot = activeSlot();
  const syn = state.studentSync ?? {};
  const poolParts = syn.pool?.participants ?? [];
  const myLines = syn.lines ?? [];
  const extra = (data.joinWaves ?? []).slice(0, syn.waveIdx ?? 0).flat();
  const fallbackRs = runState(data, myLines, extra);
  const allSt = poolParts.length
    ? poolParts.map((p) => ({ name: p.name, items: (p.lines ?? []).map((l) => l.id) }))
    : [...data.seedStudents, ...extra, ...(myLines.length ? [{ name: 'Student Order', items: myLines.map((l) => l.id) }] : [])];
  const studentCount = poolParts.length ? poolParts.length : fallbackRs.students;
  const rs = { ...fallbackRs, students: studentCount };
  const fourIds = new Set((data.menus['1234390'] ?? []).map((m) => m.id));
  const pistaIds = new Set((data.menus['1385917'] ?? []).map((m) => m.id));
  const fourBags = allSt.filter((s) => s.items.some((id) => fourIds.has(id))).length;
  const pistaBags = allSt.filter((s) => s.items.some((id) => pistaIds.has(id))).length;
  const payout = Math.max(120, Math.round(90 + rs.students * 6));
  const perOrderCost = (payout / Math.max(1, rs.students)).toFixed(0);
  const s1 = state.stops['1234390'];
  const s2 = state.stops['1385917'];
  const pickedAll = s1 && s2;
  const myBayNum = syn.bay ? Number(String(syn.bay).replace(/\D/g, '')) : null;
  const activeCount = Math.min(12, Math.max(0, rs.students));
  const unreadCount = state.notifications.filter((n) => n.unread).length;

  const pin = MAP_PINS[state.mapFocus] ?? MAP_PINS.gate;
  const gmapsEmbed = `https://maps.google.com/maps?q=${pin.q}&t=&z=${pin.z}&ie=UTF8&iwloc=&output=embed`;
  const gmapsDir = `https://www.google.com/maps/dir/Jadcherla,+Telangana/NMIMS+University+Hyderabad,+Jadcherla,+Telangana`;

  // Scooter sits cleanly at each real milestone (only advances when stops/locker complete).
  const progPct = state.loaded ? 100 : pickedAll ? 72 : (s1 || s2) ? 38 : 12;

  const bays = Array.from({ length: 12 }, (_, i) => {
    const n = i + 1;
    const owner = poolParts.find((p) => Number(String(p.bay).replace(/\D/g, '')) === n);
    const isUsed = Boolean(owner) || (!poolParts.length && n <= activeCount) || (myBayNum && n === myBayNum);
    const isBayLoaded = state.loaded || Boolean(state.loadedBays[n]);
    const cls = isBayLoaded && isUsed ? 'loaded' : isUsed ? 'assigned' : '';
    const sub = isBayLoaded && isUsed ? '65°C ✓' : owner ? owner.name : isUsed ? 'Tap to load' : 'Empty';
    return `<div class="bay-cell ${cls}" ${isUsed ? `style="cursor:pointer" data-act="r-bay" data-n="${n}"` : ''}>B${n}<small>${sub}</small></div>`;
  }).join('');

  const rHeader = `<header class="r-hdr">
      <div style="display:flex;align-items:center;gap:9px">
        <button style="border:0;background:transparent;padding:0;cursor:pointer;display:grid;place-items:center" data-act="r-tab" data-id="duty" title="Driver Home">${ICONS.swiggyPin}</button>
        <button class="r-duty" style="cursor:pointer;${state.online ? '' : 'background:#f2f3f5;color:var(--mute);border-color:#d4d7de'}" data-act="r-online">
          <span class="live-dot" style="${state.online ? '' : 'background:#9aa0ae;animation:none;box-shadow:none'}"></span>${state.online ? 'On Duty' : 'Offline'}
        </button>
      </div>
      <div class="r-icons">
        <button class="r-ico" style="position:relative;cursor:pointer;${state.tab === 'notifications' ? 'border-color:var(--orange);background:var(--orange-soft);color:var(--orange-deep)' : ''}" data-act="r-tab" data-id="notifications" title="Notifications">
          ${ICONS.bell}
          ${unreadCount ? `<span style="position:absolute;top:4px;right:5px;min-width:13px;height:13px;border-radius:99px;background:var(--orange);color:#fff;font-size:9px;font-weight:900;display:grid;place-items:center">${unreadCount}</span>` : ''}
        </button>
        <button class="r-ico" style="cursor:pointer;background:${state.tab === 'profile' ? 'var(--orange)' : '#282c3f'};color:#fff;border-color:transparent" data-act="r-tab" data-id="profile" title="Partner Profile">${ICONS.user}</button>
      </div>
    </header>
    <div class="r-strip">
      <span>Today's earnings: <b>₹${540 + (state.loaded ? payout : 0)}</b></span>
      <span>Slot: <b style="color:var(--orange-deep)">${slot.arriveBy}</b> · <b id="r-eta">${fmtEta(state.etaSec)}</b></span>
    </div>`;

  const rNav = `<nav class="bnav">
      <button class="${state.tab === 'duty' ? 'on' : ''}" data-act="r-tab" data-id="duty">${ICONS.home}<span>Duty</span></button>
      <button class="${state.tab === 'earnings' ? 'on' : ''}" data-act="r-tab" data-id="earnings">${ICONS.tag}<span>Earnings</span></button>
      <button class="${state.tab === 'batches' ? 'on' : ''}" data-act="r-tab" data-id="batches">${ICONS.locker}<span>Batches</span></button>
      <button class="${state.tab === 'more' ? 'on' : ''}" data-act="r-tab" data-id="more">${ICONS.menu}<span>More</span></button>
    </nav>`;

  const backTitle = {
    notifications: 'Notifications', profile: 'Partner Profile & Vehicle',
    earnings: 'Earnings & Incentives', batches: 'Upcoming Campus Shifts',
  };
  const backBar = (state.backTo || state.tab === 'notifications' || state.tab === 'profile')
    ? `<div class="sub-back"><button class="back-btn" data-act="r-back">←</button><span>${backTitle[state.tab] ?? 'Back'}</span></div>`
    : '';

  let body;
  if (state.tab === 'notifications') {
    // Dedicated Notifications Page (triggered by Bell icon!)
    body = `<div class="content" style="padding-bottom:78px">
      <div class="sec-title">
        <span>Rider Notifications (${unreadCount} new)</span>
        ${unreadCount ? `<button style="border:0;background:transparent;color:var(--orange-deep);font-size:12px;font-weight:800;cursor:pointer" data-act="r-read-all">Mark all read</button>` : ''}
      </div>
      ${state.notifications.map((n) => `<div class="notif-row ${n.unread ? 'unread' : ''}" data-act="r-open-notif" data-id="${n.id}">
        <div class="notif-ico">${n.icon}</div>
        <div style="flex:1;min-width:0">
          <div style="display:flex;justify-content:space-between;gap:6px">
            <b style="font-size:13.5px">${n.title}</b>
            <small style="color:var(--mute);white-space:nowrap">${n.time}</small>
          </div>
          <div style="font-size:12px;color:var(--ink-2);margin-top:3px;line-height:1.35">${n.body}</div>
        </div>
      </div>`).join('')}
    </div>`;
  } else if (state.tab === 'profile') {
    // Dedicated Partner Account / Profile Page (triggered by Account icon!)
    body = `<div class="content" style="padding-bottom:78px">
      <div class="r-done-card" style="background:linear-gradient(135deg,#1b1e28,#2d3348);text-align:left">
        <div style="display:flex;align-items:center;gap:12px">
          <div style="width:58px;height:58px;border-radius:50%;background:var(--orange);color:#fff;display:grid;place-items:center;font-size:22px;font-weight:900;border:2px solid rgba(255,255,255,.35)">RK</div>
          <div>
            <div style="font-size:18px;font-weight:900">Ravi Kumar</div>
            <div style="font-size:12px;opacity:.85">Partner ID: SWG-JAD-4082 · Jadcherla Zone</div>
            <div style="margin-top:5px"><span style="background:rgba(54,211,153,.22);color:#6ee7b7;font-size:10.5px;font-weight:800;padding:2px 8px;border-radius:99px">★ 4.92 Gold Partner · Gate-Hub Certified</span></div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-label">Duty &amp; Vehicle Status</div>
        <div class="row"><span>Shift Availability</span><button class="pill-switch ${state.online ? 'on' : ''}" data-act="r-online"></button></div>
        <div class="row"><span>Vehicle</span><b>Honda Activa 6G · TS 06 EX 4821</b></div>
        <div class="row"><span>65°C Thermal Batch Box</span><b style="color:var(--green-dark)">Verified ✓</b></div>
        <div class="row"><span>Instant Payout Account</span><b>SBI •••• 7721 (UPI)</b></div>
      </div>

      <div class="card">
        <div class="card-label">NMIMS Gate-Hub Master Access</div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
          <div style="font-size:12.5px;color:var(--ink-2);line-height:1.4">Authorized to open outside-wall heated bays <b>B1–B12</b> at NMIMS Jadcherla Main Gate (zero campus entry).</div>
          <span class="ver-tag" style="white-space:nowrap">Active ✓</span>
        </div>
      </div>
    </div>`;
  } else if (state.tab === 'earnings') {
    const todayTotal = 540 + (state.loaded ? payout : 0);
    const week = [
      { d: 'Mon', v: 490, trips: 4, batches: 2 },
      { d: 'Tue', v: 560, trips: 5, batches: 2 },
      { d: 'Wed', v: 620, trips: 5, batches: 3 },
      { d: 'Thu', v: 510, trips: 4, batches: 2 },
      { d: 'Fri', v: 740, trips: 6, batches: 3 },
      { d: 'Sat', v: 820, trips: 6, batches: 3 },
      { d: 'Today', v: todayTotal, trips: 4 + (state.loaded ? 1 : 0), batches: 1 + (state.loaded ? 1 : 0) },
    ];
    const maxV = Math.max(...week.map((x) => x.v));
    const sel = week[state.selectedDay] ?? week[6];
    body = `<div class="content" style="padding-bottom:78px">
      <div class="earn-grid">
      <div style="display:flex;flex-direction:column;gap:14px">
      <div class="r-done-card" style="background:linear-gradient(135deg,#1b1e28,#2f354a)">
        <div style="font-size:11.5px;opacity:.8">TODAY'S EARNINGS · JADCHERLA ZONE</div>
        <div style="font-size:30px;font-weight:900;margin:4px 0">₹${todayTotal}</div>
        <div class="r-done-stats">
          <div><b>${4 + (state.loaded ? 1 : 0)}</b><small>Trips done</small></div>
          <div><b>${18 + (state.loaded ? rs.students : 0)}</b><small>Orders dropped</small></div>
          <div><b>4.9 ★</b><small>Partner rating</small></div>
        </div>
      </div>

      <div class="card">
        <div class="card-label">Gate-Hub Batch vs Solo Outskirts Trip</div>
        <div class="row"><span>Solo 11 km campus trip</span><span>₹55 · 12 min wait</span></div>
        <div class="row"><span><b>Gate-Hub Campus Batch</b></span><b style="color:var(--green-dark)">₹${payout} · 2 min drop</b></div>
        <div class="row"><span>Phone calls to students</span><b style="color:var(--green-dark)">0 calls (auto QR)</b></div>
      </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:14px">
      <div class="card">
        <div class="row" style="padding:0;margin-bottom:8px"><div class="card-label" style="margin:0">This Week's Earnings</div><b>₹${week.reduce((s, x) => s + x.v, 0).toLocaleString('en-IN')}</b></div>
        <div class="echart-tip" id="echart-tip">
          <span><b>${sel.d}</b> · ${sel.trips} trips (${sel.batches} Gate-Hub batches)</span>
          <b style="color:var(--orange-deep);font-size:14px">₹${sel.v}</b>
        </div>
        <div class="echart" id="echart">
          ${week.map((x, idx) => `<div class="ebar ${idx === state.selectedDay ? 'active' : ''}" data-act="r-day" data-idx="${idx}" data-day="${x.d}" data-val="${x.v}" data-trips="${x.trips}" data-batches="${x.batches}">
            <span class="val">₹${x.v}</span>
            <i style="height:${Math.round((x.v / maxV) * 68)}px"></i>
            <small>${x.d}</small>
          </div>`).join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-label">Recent Batch Drops</div>
        ${state.loaded ? `<div class="r-stop"><div style="display:flex;align-items:center;gap:10px"><div class="r-thumb"><img src="/img/rest-1234390.jpg?v=4" alt="Batch"></div><div><b>NMIMS ${slot.arriveBy} Gate-Hub</b><div style="font-size:11.5px;color:var(--mute)">${rs.students} orders · 2-min drop</div></div></div><b style="color:var(--green-dark)">+₹${payout}</b></div>` : ''}
        <div class="r-stop"><div style="display:flex;align-items:center;gap:10px"><div class="r-thumb"><img src="/img/rest-1385917.jpg?v=4" alt="Batch"></div><div><b>NMIMS 7:30 PM Gate-Hub</b><div style="font-size:11.5px;color:var(--mute)">9 orders · Heated locker</div></div></div><b>+₹144</b></div>
        <div class="r-stop"><div style="display:flex;align-items:center;gap:10px"><div class="r-thumb"><img src="/img/rest-1228157.jpg?v=4" alt="Town"></div><div><b>Jadcherla Town Cluster</b><div style="font-size:11.5px;color:var(--mute)">3 local trips</div></div></div><b>+₹196</b></div>
      </div>
      </div>
      </div>
    </div>`;
  } else if (state.tab === 'batches') {
    const slotImgs = { dinner: '/img/rest-1234390.jpg?v=4', evening: '/img/rest-1385917.jpg?v=4', latenight: '/img/biryani.jpg?v=4' };
    body = `<div class="content" style="padding-bottom:78px">
      <div class="sec-title"><span>Scheduled NMIMS Gate-Hub Slots</span><small>11.0 km</small></div>
      ${(data.slots ?? []).map((s) => {
        const estPay = s.lateNight ? payout : s.id === 'evening' ? 148 : 132;
        const active = s.id === slot.id;
        return `<div class="card" style="${active ? 'border-color:var(--orange);background:#fffaf5' : ''}">
          <div style="display:flex;gap:11px;align-items:center;margin-bottom:10px">
            <div class="r-thumb" style="width:54px;height:54px"><img src="${slotImgs[s.id] || '/img/biryani.jpg?v=4'}" alt="${s.label}"></div>
            <div style="flex:1;min-width:0">
              <div class="row" style="padding:0"><b style="font-size:14.5px">${s.label}</b><b style="color:var(--green-dark);font-size:15px">₹${estPay}</b></div>
              <div style="font-size:11.5px;color:var(--mute);margin-top:2px">Pickup after ${s.orderBy} · Warm locker till ${s.pickupUntil}</div>
            </div>
          </div>
          <button class="${active ? 'sbtn' : 'sbtn ghost'}" style="width:100%" data-act="r-select-slot" data-id="${s.id}">${active ? 'Active Batch · Open Duty →' : 'Accept & Open Batch'}</button>
        </div>`;
      }).join('')}
    </div>`;
  } else if (state.tab === 'more') {
    body = `<div class="content" style="padding-bottom:78px">
      <div class="sec-title"><span>Partner Tools &amp; Support</span></div>
      <div class="acc-list">
        <div class="acc-row" data-act="r-more-open" data-id="profile"><span class="acc-row-l"><span>👤</span><span>Partner Profile &amp; Vehicle</span></span><span style="color:var(--mute)">›</span></div>
        <div class="acc-row" data-act="r-more-open" data-id="notifications"><span class="acc-row-l"><span>🔔</span><span>Batch Alerts &amp; Notifications</span>${unreadCount ? `<span class="new-tag">${unreadCount}</span>` : ''}</span><span style="color:var(--mute)">›</span></div>
        <div class="acc-row" data-act="r-more-open" data-id="batches"><span class="acc-row-l"><span>📅</span><span>Upcoming Campus Shifts</span></span><span style="color:var(--mute)">›</span></div>
        <div class="acc-row" data-act="r-more-open" data-id="earnings"><span class="acc-row-l"><span>🏆</span><span>Streak Incentives (+₹50)</span></span><span style="color:var(--mute)">›</span></div>
        <div class="acc-row" data-act="r-reset"><span class="acc-row-l"><span>🔄</span><span>Reset Current Demo Batch</span></span><span style="color:var(--mute)">›</span></div>
      </div>
      <div class="card">
        <div class="card-label">Gate-Hub Safety Protocol</div>
        <div style="font-size:12.5px;color:var(--ink-2);line-height:1.45">Riders load sealed QR bags only from the <b>outside wall</b> of the NMIMS Main Gate locker. No campus entry, no student calls, 2-minute drop SLA.</div>
      </div>
    </div>`;
  } else {
    // DUTY HOME SCREEN (right column on desktop; stacks cleanly under map+scooter on mobile)
    body = `<div class="content driver-duty-body" style="padding-top:10px;padding-bottom:78px">
      ${state.loaded ? `<div class="r-done-card">
        <div style="font-size:26px;line-height:1;margin-bottom:6px">✓</div>
        <div style="font-size:18px;font-weight:900">₹${payout} Credited to Wallet!</div>
        <div style="font-size:12px;opacity:.92;margin-top:3px">All ${rs.students} heated bays locked · Students auto-notified with QR/PIN</div>
        <div class="r-done-stats">
          <div><b>2 min</b><small>Gate drop</small></div>
          <div><b>0 calls</b><small>Zero waiting</small></div>
          <div><b>₹${perOrderCost}</b><small>Cost / order</small></div>
        </div>
      </div>` : ''}

      <div class="card">
        <div class="card-label">Pickup Stops · Jadcherla Town (400m apart)</div>
        <div class="r-stop">
          <div style="display:flex;align-items:center;gap:10px;min-width:0">
            <div class="r-thumb"><img src="/img/rest-1234390.jpg?v=4" alt="Four Seasons"></div>
            <div style="min-width:0">
              <div style="font-size:14px;font-weight:800">Four Seasons Restaurant</div>
              <div style="font-size:11.5px;color:var(--mute)">${fourBags} sealed QR bags · Bay tags B1–B${Math.max(1, fourBags)}</div>
            </div>
          </div>
          <button class="r-chk ${s1 ? 'done' : ''}" data-act="r-pick" data-id="1234390">${s1 ? 'Picked ✓' : 'Pick Up'}</button>
        </div>
        <div class="r-stop">
          <div style="display:flex;align-items:center;gap:10px;min-width:0">
            <div class="r-thumb"><img src="/img/rest-1385917.jpg?v=4" alt="Pista House"></div>
            <div style="min-width:0">
              <div style="font-size:14px;font-weight:800">Pista House Tea &amp; Bakery</div>
              <div style="font-size:11.5px;color:var(--mute)">${pistaBags} sealed QR bags · 400m away</div>
            </div>
          </div>
          <button class="r-chk ${s2 ? 'done' : ''}" data-act="r-pick" data-id="1385917">${s2 ? 'Picked ✓' : 'Pick Up'}</button>
        </div>
      </div>

      ${poolParts.length ? `<div class="card">
        <div class="card-label">Live Student Orders in This Batch (${poolParts.length})</div>
        <div class="pool-roster" style="margin:0">${poolParts.map((p) => {
          const st = p.status === 'captured' ? 'captured' : p.status === 'held' ? 'held' : 'cart';
          const stLabel = st === 'captured' ? 'Paid ✓' : st === 'held' ? 'UPI Hold' : 'Adding';
          return `<div class="prow">
            <div class="prow-left">
              <div class="pava">${(p.name || '?')[0].toUpperCase()}</div>
              <div style="min-width:0;flex:1">
                <div class="pname">${p.name} <span style="font-weight:600;color:var(--mute);font-size:11px">· Bay #${p.bay}</span></div>
                <div class="pitems">${p.itemsText || 'Campus order'}</div>
              </div>
            </div>
            <div style="text-align:right;flex-shrink:0">
              <div style="font-size:12px;font-weight:800">₹${Math.round(p.foodTotal || 0)}</div>
              <span class="pstat ${st}">${stLabel}</span>
            </div>
          </div>`;
        }).join('')}</div>
      </div>` : ''}

      <div class="card">
        <div class="row" style="padding:0;margin-bottom:4px">
          <div class="card-label" style="margin:0">Drop · NMIMS Main Gate Outside Wall</div>
          <span style="font-size:11px;font-weight:700;color:var(--green-dark)">Zero campus entry</span>
        </div>
        <div style="font-size:12px;color:var(--mute)">Tap individual bays or scan Master QR to load all bags into heated 65°C bays:</div>
        <div class="bay-grid">${bays}</div>
        ${state.loaded
          ? `<button class="btn ghost" data-act="r-reset">Reset Batch Demo</button>`
          : `<button class="r-cta" data-act="r-load"><span>${state.scanning ? 'Scanning Outside Master QR...' : pickedAll ? `Scan Master QR & Load ${rs.students} Bays` : `Confirm Pickups & Load ${rs.students} Bays`}</span><span>››</span></button>`}
      </div>
    </div>`;
  }

  // Persistent shell keeps Google Maps iframe mounted without reloading on live sync updates.
  if (!document.getElementById('r-top-slot')) {
    root.innerHTML = `<div id="r-top-slot"></div>
      <div id="r-main-wrap">
        <div id="r-map-slot" class="r-map-col">
          <div class="r-map">
            <iframe id="r-gmap-if" referrerpolicy="no-referrer-when-downgrade" title="Google Map NMIMS Jadcherla"></iframe>
            <div class="r-map-pill" id="r-map-pill"></div>
          </div>
          <div class="r-map-chips" id="r-map-chips"></div>
          <div id="r-scooter-slot"></div>
        </div>
        <div id="r-body-slot"></div>
      </div>
      <div id="r-nav-slot"></div>
      <div id="r-splash-slot"></div>`;
  }
  document.getElementById('r-top-slot').innerHTML = `${rHeader}${backBar}`;
  const mainWrap = document.getElementById('r-main-wrap');
  const mapSlot = document.getElementById('r-map-slot');
  const showMap = state.tab === 'duty';
  mainWrap.className = showMap ? 'driver-duty-grid' : '';
  mapSlot.style.display = showMap ? 'flex' : 'none';
  if (showMap) {
    const ifr = document.getElementById('r-gmap-if');
    if (ifr && ifr.dataset.url !== gmapsEmbed) {
      ifr.dataset.url = gmapsEmbed;
      ifr.src = gmapsEmbed;
    }
    document.getElementById('r-map-pill').innerHTML = `<div><b style="color:var(--ink)">Campus Batch · ${rs.students} Orders</b><div style="font-size:11px;color:var(--green-dark);font-weight:700">₹${payout} guaranteed · 11.0 km · 1 trip</div></div><a class="r-nav-chip" href="${gmapsDir}" target="_blank" rel="noopener">↗ Maps</a>`;
    document.getElementById('r-map-chips').innerHTML = Object.entries(MAP_PINS).map(([k, v]) => `<button class="mchip ${state.mapFocus === k ? 'on' : ''}" data-act="r-map" data-id="${k}">${v.label}</button>`).join('');
    document.getElementById('r-scooter-slot').innerHTML = `<div class="scooter-track">
        <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:800">
          <span>${state.loaded ? '✓ Batch Delivered to Gate-Hub Locker' : pickedAll ? 'En route to NMIMS Main Gate (11.0 km)' : 'Collecting sealed bags in Jadcherla Town'}</span>
          <span id="sc-pct" style="color:var(--orange-deep)">${progPct}%</span>
        </div>
        <div class="sc-rail">
          <div class="sc-fill" id="sc-fill" style="width:${progPct}%"></div>
          <div class="sc-bike" id="sc-bike" style="left:${progPct}%">🛵</div>
        </div>
        <div class="sc-stops">
          <span class="${s1 ? 'lit' : ''}">1. Four Seasons</span>
          <span class="${s2 ? 'lit' : ''}">2. Pista House</span>
          <span class="${state.loaded ? 'lit' : ''}">🔒 NMIMS Gate</span>
        </div>
      </div>`;
  }
  document.getElementById('r-body-slot').innerHTML = body;
  document.getElementById('r-nav-slot').innerHTML = rNav;
  document.getElementById('r-splash-slot').innerHTML = splashScreen();
}

function highlightDayBar(barEl) {
  if (!barEl) return;
  const idx = Number(barEl.dataset.idx);
  state.selectedDay = idx;
  root.querySelectorAll('#echart .ebar').forEach((el) => el.classList.toggle('active', Number(el.dataset.idx) === idx));
  const tip = document.getElementById('echart-tip');
  if (tip) {
    tip.innerHTML = `<span><b>${barEl.dataset.day}</b> · ${barEl.dataset.trips} trips (${barEl.dataset.batches} Gate-Hub batches)</span><b style="color:var(--orange-deep);font-size:14px">₹${barEl.dataset.val}</b>`;
  }
}

root.addEventListener('mouseover', (e) => {
  const bar = e.target.closest('#echart .ebar');
  if (bar) highlightDayBar(bar);
});

root.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const a = t.dataset.act;
  if (a === 'skip-splash') state.splash = false;
  else if (a === 'r-online') state.online = !state.online;
  else if (a === 'r-map') state.mapFocus = t.dataset.id;
  else if (a === 'r-day') { highlightDayBar(t); return; }
  else if (a === 'r-back') { state.tab = state.backTo || 'duty'; state.backTo = null; window.scrollTo(0, 0); }
  else if (a === 'r-more-open') { state.backTo = 'more'; state.tab = t.dataset.id; window.scrollTo(0, 0); }
  else if (a === 'r-tab') {
    const target = t.dataset.id;
    state.backTo = (target === 'notifications' || target === 'profile') ? (state.tab === target ? state.backTo : state.tab) : null;
    state.tab = target;
    window.scrollTo(0, 0);
  }
  else if (a === 'r-read-all') { state.notifications.forEach((n) => { n.unread = false; }); }
  else if (a === 'r-open-notif') {
    const n = state.notifications.find((x) => x.id === t.dataset.id);
    if (n) { n.unread = false; state.backTo = 'notifications'; state.tab = n.go; window.scrollTo(0, 0); }
  }
  else if (a === 'r-select-slot') { state.slotId = t.dataset.id; state.backTo = null; state.tab = 'duty'; writeSync({ slotId: state.slotId }); window.scrollTo(0, 0); }
  else if (a === 'r-pick') {
    state.stops[t.dataset.id] = !state.stops[t.dataset.id];
    state.rideOffset = 0;
    if (state.stops['1234390'] && !state.stops['1385917']) state.mapFocus = 'pista';
    else if (state.stops['1234390'] && state.stops['1385917']) state.mapFocus = 'gate';
    writeSync({ stops: { ...state.stops } });
  }
  else if (a === 'r-bay') {
    const n = Number(t.dataset.n);
    state.loadedBays[n] = !state.loadedBays[n];
    writeSync({ loadedBays: { ...state.loadedBays } });
  }
  else if (a === 'r-load') {
    state.scanning = true;
    writeSync({ riderScanning: true });
    render();
    setTimeout(() => {
      state.scanning = false;
      state.stops['1234390'] = true;
      state.stops['1385917'] = true;
      state.loaded = true;
      state.rideOffset = 0;
      state.mapFocus = 'gate';
      writeSync({ riderScanning: false, riderLoaded: true, stops: { ...state.stops }, slotId: state.slotId });
      render();
    }, 650);
    return;
  } else if (a === 'r-reset') {
    state.stops = { '1234390': false, '1385917': false };
    state.loadedBays = {};
    state.loaded = false;
    state.rideOffset = 0;
    state.backTo = null;
    state.tab = 'duty';
    writeSync({ riderLoaded: false, riderScanning: false, stops: { '1234390': false, '1385917': false }, loadedBays: {} });
  }
  render();
});

const rtChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('swiggy_gatehub_rt') : null;
if (rtChannel) {
  rtChannel.onmessage = (ev) => {
    if (ev.data?.type === 'pool') {
      state.studentSync = { ...(state.studentSync ?? {}), pool: ev.data.pool };
      if (ev.data.pool?.slotId) state.slotId = ev.data.pool.slotId;
      render();
    }
  };
}

window.addEventListener('storage', (e) => {
  if (e.key === SYNC_KEY || e.key === 'swiggy_gatehub_pool_v1') {
    readSync();
    try {
      const p = localStorage.getItem('swiggy_gatehub_pool_v1');
      if (p) state.studentSync = { ...(state.studentSync ?? {}), pool: JSON.parse(p) };
    } catch { /* ignore */ }
    render();
  }
});

async function loadAppData() {
  try {
    const r = await fetch('/api/campus-run');
    if (r.ok && (r.headers.get('content-type') || '').includes('json')) return await r.json();
  } catch { /* static host fallback */ }
  return await (await fetch('./data.json')).json();
}

data = await loadAppData();
if (new URLSearchParams(location.search).get('nosplash') === '1') state.splash = false;
readSync();
render();

// Live ticking ETA countdown in header (DOM-only, zero iframe flicker!)
setInterval(() => {
  if (!state.loaded && state.etaSec > 0) state.etaSec--;
  const el = document.getElementById('r-eta');
  if (el) el.textContent = state.loaded ? 'Done ✓' : fmtEta(state.etaSec);
}, 1000);

setTimeout(() => {
  const sp = document.getElementById('splash');
  state.splash = false;
  if (!sp) return;
  sp.classList.add('out');
  setTimeout(() => sp.remove(), 460);
}, 1400);
