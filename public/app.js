import { money, money2, allMenuItems, linesTotal, runState, compare, parseRequest, shareCardText, poolSummary, buildInviteUrl, parseInviteUrl } from './logic.js';

const SYNC_KEY = 'swiggy_gatehub_sync_v1';
const POOL_KEY = 'swiggy_gatehub_pool_v1';
const root = document.getElementById('root');

const USERS = {
  aastha: { id: 'aastha', name: 'Aastha', email: 'aastha@nmims.edu.in', phone: '+91 - 98XXX XXXXX' },
  namitha: { id: 'namitha', name: 'Namitha', email: 'namitha@nmims.edu.in', phone: '+91 - 97XXX XXXXX' },
  rohan: { id: 'rohan', name: 'Rohan', email: 'rohan@nmims.edu.in', phone: '+91 - 96XXX XXXXX' },
};

const state = {
  userId: 'aastha', // aastha | namitha | rohan
  carts: { aastha: [], namitha: [], rohan: [] },
  pool: null, // starts at 0 students! { id, slotId, dropTime, orderBy, pickupUntil, startedBy, minAmount, participants: [], confirmed }
  poolExpanded: false,
  inviteFrom: null, // first name ONLY when opened via private WhatsApp invite link
  screen: 'home', // home | menu | offers | cart | dineout | tracking | account
  offersFilter: 'all', // all | campus | vouchers | dineout
  accPage: null, // null | addresses | payments | refunds | wallet | gatehub | rewards | vouchers | train | favourites | gifts | contact | help
  dotsOpen: false,
  favRests: [],
  favDishes: [],
  payMethod: 'Paytm UPI',
  savedCards: [
    { id: 'c1', label: 'HDFC Bank Debit •••• 4821', net: 'VISA' },
    { id: 'c2', label: 'SBI Student Card •••• 1904', net: 'RuPay' },
  ],
  addCardOpen: false,
  scratched: { v2: true, v4: true },
  trainMode: 'pnr', // pnr | train
  giftCards: [],
  openFaq: null,
  contactPrefs: { shareContact: false, lockerSms: true },
  copiedVoucher: null,
  pnrMsg: null,
  pastTab: 'food', // food | gatehub | dineout
  ratings: {},
  pastOrders: [
    { id: 'po1', restId: '1234390', rest: 'Four Seasons Restaurant', area: 'JADCHERLA · BAY #B4', img: '/img/rest-1234390.jpg?v=4', itemIds: ['184898662', '184898647'], summary: 'Kadhai paneer, Dal makhani', date: 'December 14, 10:15 PM', total: 498, tag: 'gatehub' },
    { id: 'po2', restId: '1385917', rest: 'Pista House Tea & Bakery', area: 'JADCHERLA · BAY #B2', img: '/img/rest-1385917.jpg?v=4', itemIds: ['203235773', '203235771'], summary: 'Chicken Cheese Burger, French Fries', date: 'December 12, 9:00 PM', total: 205, tag: 'gatehub' },
    { id: 'po3', restId: '1385917', rest: 'Pista House Tea & Bakery', area: 'JADCHERLA · SOLO DELIVERY', img: '/img/rest-1385917.jpg?v=4', itemIds: ['203235782'], summary: 'Special Veg Pizza [7 Inch]', date: 'December 10, 4:15 PM', total: 266, tag: 'food' },
    { id: 'po4', restId: '1234390', rest: 'Four Seasons Restaurant', area: 'JADCHERLA · SOLO DELIVERY', img: '/img/rest-1234390.jpg?v=4', itemIds: ['184898668'], summary: 'Chicken tikka masala', date: 'December 8, 2:10 PM', total: 478, tag: 'food' },
    { id: 'po5', restId: '1234390', rest: 'Four Seasons Family Dining', area: 'JADCHERLA TOWN · TABLE FOR 6', img: '/img/rest-1234390.jpg?v=4', itemIds: [], summary: 'Weekend Group Table · 20% Student Off', date: 'December 7, 8:00 PM', total: 1440, tag: 'dineout' },
  ],
  subnav: 'all', // all | offers | gatehub | latenight
  homeSplit: 'explore', // explore (default) | drop
  slotId: 'early', // defaults to 6:40 PM Campus Drop!
  deliveryMode: 'gatehub', // express | standard | gatehub
  segTab: 'type', // type | tip | instructions
  tip: 0,
  instruction: 'Notify me when loaded in heated Gate-Hub locker',
  cymTab: 'popular', // popular | snacks | curries
  billOpen: true,
  cutlery: false,
  lines: [],
  waveIdx: 0,
  activeRest: null,
  vegOnly: false,
  search: '',
  studentOne: false,
  sheet: null, // null | 'ai' | 'whatsapp'
  chat: [],
  stage: 0,
  pin: null,
  bay: null,
  copied: false,
  bookedDeal: null,
  splash: true,
};
let data;
let timer;

const currentUser = () => USERS[state.userId] ?? USERS.aastha;
const myPoolEntry = () => state.pool?.participants?.find((p) => p.userId === state.userId) ?? null;
const rtChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('swiggy_gatehub_rt') : null;

function summarizeLines(lines) {
  if (!lines?.length) return 'No items';
  return lines.map((l) => `${l.qty > 1 ? l.qty + '× ' : ''}${item(l.id)?.name ?? ''}`).filter(Boolean).join(', ');
}

function savePool(broadcast = true) {
  try {
    if (state.pool) localStorage.setItem(POOL_KEY, JSON.stringify(state.pool));
    else localStorage.removeItem(POOL_KEY);
    if (broadcast) rtChannel?.postMessage({ type: 'pool', pool: state.pool });
  } catch { /* ignore */ }
}

function loadPool() {
  try {
    const raw = localStorage.getItem(POOL_KEY);
    state.pool = raw ? JSON.parse(raw) : null;
    if (state.pool?.slotId) state.slotId = state.pool.slotId;
    // Re-hydrate current user's cart lines from shared pool so edits stay synced across tabs
    const me = myPoolEntry();
    if (me?.lines) {
      state.lines = me.lines.map((l) => ({ ...l }));
      state.carts[state.userId] = [...state.lines];
      state.bay = me.bay;
      state.pin = me.pin;
    } else if (!state.pool) {
      state.lines = [];
      state.carts = { aastha: [], namitha: [], rohan: [] };
    }
  } catch { /* ignore */ }
}

// Live-sync every student's cart items into the shared NMIMS campus pool immediately on +/-!
function syncCurrentCartToPool() {
  if (!data) return;
  const u = currentUser();
  const slot = activeSlot();
  const menu = allMenuItems(data);
  state.carts[u.id] = state.lines.map((l) => ({ ...l }));

  if (!state.lines.length) {
    if (state.pool) {
      state.pool.participants = state.pool.participants.filter((p) => p.userId !== u.id || p.status === 'captured');
      if (!state.pool.participants.length) state.pool = null;
      savePool();
      syncToDriver({ pool: state.pool });
    }
    return;
  }

  if (!state.pool) {
    state.pool = {
      id: 'NMIMS-' + slot.arriveBy.replace(/[^0-9A-Za-z]/g, ''),
      slotId: state.slotId,
      dropTime: slot.arriveBy,
      orderBy: slot.orderBy,
      pickupUntil: slot.pickupUntil,
      startedBy: u.name,
      minAmount: 1000,
      participants: [],
      confirmed: false,
    };
  }

  const foodTotal = linesTotal(state.lines, menu, 'campusPrice');
  const itemsText = summarizeLines(state.lines);
  const existing = state.pool.participants.find((p) => p.userId === u.id);
  if (existing) {
    existing.lines = state.lines.map((l) => ({ ...l }));
    existing.foodTotal = foodTotal;
    existing.itemsText = itemsText;
  } else {
    state.pool.participants.push({
      userId: u.id,
      name: u.name,
      lines: state.lines.map((l) => ({ ...l })),
      foodTotal,
      itemsText,
      bay: 'B' + (state.pool.participants.length + 1),
      pin: String(Math.floor(1000 + Math.random() * 9000)),
      status: 'cart',
    });
  }
  savePool();
  syncToDriver({ pool: state.pool, slotId: state.pool.slotId });
}

function switchStudent(uid, { viaInviteFrom = null, targetScreen = 'home' } = {}) {
  state.carts[state.userId] = [...state.lines];
  state.userId = uid;
  const entry = state.pool?.participants?.find((p) => p.userId === uid) ?? null;
  state.lines = entry?.lines ? entry.lines.map((l) => ({ ...l })) : [...(state.carts[uid] ?? [])];
  state.inviteFrom = viaInviteFrom;
  state.sheet = null;
  state.dotsOpen = false;
  state.accPage = null;
  state.splash = false;
  state.copied = false;
  if (state.pool?.slotId) state.slotId = state.pool.slotId;
  if (entry) {
    state.bay = entry.bay;
    state.pin = entry.pin;
  }
  state.screen = targetScreen;
  window.scrollTo(0, 0);
  render();
}

const STAGES = [
  'Slot locked · campus batch confirmed',
  'Restaurants preparing full-menu orders',
  '1 rider picked up campus batch',
  'Loaded in Heated Gate-Hub Locker',
  'Collected inside Main Gate ✓',
];

const HERO_SLIDES = [
  { left: '/img/biryani.jpg?v=4', right: '/img/pizza.jpg?v=4', leftRest: '1234390', rightRest: '1385917' },
  { left: '/img/dish-184898668.jpg?v=4', right: '/img/dish-203235773.jpg?v=4', leftRest: '1234390', rightRest: '1385917' },
  { left: '/img/dish-184898662.jpg?v=4', right: '/img/dish-203235786.jpg?v=4', leftRest: '1234390', rightRest: '1385917' },
  { left: '/img/dish-184898680.jpg?v=4', right: '/img/dish-203235771.jpg?v=4', leftRest: '1234390', rightRest: '1385917' },
];
let heroIdx = 0;

function slotHeadline(slot) {
  if (slot.id === 'early') return '6:40 PM Campus Drop <span>Split Delivery</span>';
  if (slot.id === 'dinner') return 'Fresh Dinner <span>Zero ₹2k Min</span>';
  if (slot.id === 'evening') return 'Peak Hostel Drop <span>No Markup</span>';
  return 'Warm Food <span>Past 10 PM</span>';
}

function slotCountdown(orderBy) {
  const m = String(orderBy).match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!m) return `ORDER BY ${orderBy}`;
  let h = Number(m[1]) % 12 + (m[3].toUpperCase() === 'PM' ? 12 : 0);
  const now = new Date();
  const target = new Date(now);
  target.setHours(h, Number(m[2]), 0, 0);
  if (target <= now) target.setDate(target.getDate() + 1);
  const diff = Math.max(0, Math.floor((target - now) / 1000));
  const hh = String(Math.floor(diff / 3600)).padStart(2, '0');
  const mm = String(Math.floor((diff % 3600) / 60)).padStart(2, '0');
  const ss = String(diff % 60).padStart(2, '0');
  return `CLOSES IN ${hh}:${mm}:${ss}`;
}

const ICONS = {
  search: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>`,
  bag: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 7h12l1 13H5L6 7z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>`,
  grid: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="8" cy="8" r="2.6"/><circle cx="16" cy="8" r="2.6"/><circle cx="8" cy="16" r="2.6"/><circle cx="16" cy="16" r="2.6"/></svg>`,
  tag: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M20.6 11.4l-8-8A2 2 0 0 0 11.2 3H5a2 2 0 0 0-2 2v6.2a2 2 0 0 0 .6 1.4l8 8a2 2 0 0 0 2.8 0l6.2-6.2a2 2 0 0 0 0-2.8zM7.5 9A1.5 1.5 0 1 1 9 7.5 1.5 1.5 0 0 1 7.5 9z"/></svg>`,
  locker: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M4 12h16M12 3v18M8 7.5h.01M16 7.5h.01M8 16.5h.01M16 16.5h.01"/></svg>`,
  moon: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`,
  home: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5z"/></svg>`,
  menu: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h10"/></svg>`,
  dine: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 3v18M11 3v6a4 4 0 0 1-8 0V3M17 3v18M17 3c3 1 4 4 4 8h-4"/></svg>`,
  cart: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 7h12l1 13H5L6 7z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>`,
  bell: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`,
  user: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6"/></svg>`,
  swiggyPin: `<svg width="28" height="28" viewBox="0 0 36 36" fill="none"><rect width="36" height="36" rx="9" fill="#ff5200"/><path d="M18 5C12.5 5 8.5 9.1 8.5 14.5c0 5.3 4.8 10.6 8.4 15.4.5.7 1.7.7 2.2 0 3.6-4.8 8.4-10.1 8.4-15.4C27.5 9.1 23.5 5 18 5z" fill="#fff"/><path d="M27.6 14.3c-2.1.7-5.3 1-8.3 1-1.1 0-1.6-.6-1.6-1.6V9.5c0-.5.4-.9.9-.9s.9.4.9.9v3.6c0 .3.2.5.5.5 2.5 0 5.5-.3 7.6-1.1v1.8z" fill="#ff5200"/><path d="M10.4 20.8h6.7c1.2 0 2 .8 2 2v3.1c0 .5-.4.9-.9.9s-.9-.4-.9-.9v-2.7c0-.3-.3-.6-.6-.6h-5.4l-.9-1.8z" fill="#ff5200"/></svg>`,
};

// Studio-grade unique food photo per restaurant ID (4) and dish ID (25).
const KNOWN_RESTS = new Set(['1234390', '1385917', '1228157', '1311779']);
const KNOWN_DISHES = new Set([
  '184898646','184898647','184898660','184898661','184898662','184898663','184898664','184898665',
  '184898668','184898669','184898672','184898673','184898675','184898676','184898677','184898680','184898723',
  '203235771','203235806','203235781','203235770','203235773','203235786','203235782','203235789',
]);
const EXTRA_REST_IMGS = ['/img/dal.jpg?v=4', '/img/platter.jpg?v=4', '/img/biryani.jpg?v=4', '/img/chicken-curry.jpg?v=4'];

function localDishImg(m) {
  if (m?.id && KNOWN_DISHES.has(String(m.id))) return `/img/dish-${m.id}.jpg?v=4`;
  return m?.imageUrl || '/img/biryani.jpg?v=4';
}

function localRestImg(r) {
  if (r?.id && KNOWN_RESTS.has(String(r.id))) return `/img/rest-${r.id}.jpg?v=4`;
  const idx = [...String(r?.id ?? r?.name ?? '0')].reduce((a, c) => a + c.charCodeAt(0), 0) % EXTRA_REST_IMGS.length;
  return EXTRA_REST_IMGS[idx];
}

function imgTag(primaryUrl, studioUrl, alt = '') {
  const src = studioUrl || primaryUrl;
  return `<img src="${src}" data-fb="/img/biryani.jpg?v=4" alt="${alt.replace(/"/g, '&quot;')}" onerror="if(this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb='';}">`;
}

function qrSvg(code) {
  const seed = [...String(code)].reduce((a, c) => a * 31 + c.charCodeAt(0), 7);
  const cells = [];
  const finder = (ox, oy) => {
    cells.push(`<rect x="${ox}" y="${oy}" width="7" height="7" fill="#02060c"/>`);
    cells.push(`<rect x="${ox + 1}" y="${oy + 1}" width="5" height="5" fill="#fff"/>`);
    cells.push(`<rect x="${ox + 2}" y="${oy + 2}" width="3" height="3" fill="#02060c"/>`);
  };
  finder(0, 0); finder(14, 0); finder(0, 14);
  for (let y = 0; y < 21; y++) {
    for (let x = 0; x < 21; x++) {
      const inFinder = (x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12);
      if (!inFinder && ((seed + x * 17 + y * 31 + x * y) % 3 === 0)) {
        cells.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="#02060c"/>`);
      }
    }
  }
  return `<svg width="108" height="108" viewBox="0 0 21 21" shape-rendering="crispEdges">${cells.join('')}</svg>`;
}

const partnerRests = () => data.restaurants.filter((r) => r.partner && data.menus[r.id]?.length);
const activeSlot = () => (data.slots ?? []).find((s) => s.id === state.slotId) ?? data.slots[0];
const item = (id) => allMenuItems(data).find((m) => m.id === id);
const qtyOf = (id) => state.lines.find((l) => l.id === id)?.qty ?? 0;
const cartCount = () => state.lines.reduce((s, l) => s + l.qty, 0);
const cartCampusTotal = () => state.lines.reduce((s, l) => s + (item(l.id)?.campusPrice ?? 0) * l.qty, 0);
const livePoolSummary = () => poolSummary(data, state.pool, state.lines, state.userId);

function setQty(id, d) {
  const l = state.lines.find((x) => x.id === id);
  if (l) l.qty += d; else if (d > 0) state.lines.push({ id, qty: d });
  state.lines = state.lines.filter((x) => x.qty > 0);
  syncCurrentCartToPool();
}

function tileQtyControl(id) {
  const q = qtyOf(id);
  return q === 0
    ? `<button class="cym-plus" data-act="inc" data-id="${id}" title="Add">+</button>`
    : `<div class="cym-step"><button data-act="dec" data-id="${id}" title="Decrease">−</button><span>${q}</span><button data-act="inc" data-id="${id}" title="Increase">+</button></div>`;
}

const plumMenuBtn = () => `<button class="menu-circle" data-act="nav" data-to="account" title="My Account">≡</button>`;
const whiteDotsBtn = () => `<button class="dots-btn" data-act="toggle-dots" title="Options">⋮</button>`;

function renderPoolRoster(participants) {
  if (!participants?.length) return '';
  return `<div class="pool-roster">${participants.map((p) => {
    const isMe = p.userId === state.userId;
    const st = p.status === 'captured' ? 'captured' : p.status === 'held' ? 'held' : 'cart';
    const stLabel = st === 'captured' ? 'Paid' : st === 'held' ? 'UPI Hold' : 'In cart';
    const itemsLine = p.itemsText || summarizeLines(p.lines);
    return `<div class="prow ${isMe ? 'me' : ''}">
      <div class="prow-left">
        <div class="pava">${(p.name || '?')[0].toUpperCase()}</div>
        <div style="min-width:0;flex:1">
          <div class="pname">${p.name}${isMe ? ' (You)' : ''}</div>
          <div class="pitems">${itemsLine}</div>
        </div>
      </div>
      <div style="text-align:right;flex-shrink:0">
        <div style="font-size:12.5px;font-weight:800">${money(p.foodTotal)}</div>
        <span class="pstat ${st}">${stLabel}</span>
      </div>
    </div>`;
  }).join('')}</div>`;
}

const WA_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><path d="M21 11.5a8.5 8.5 0 0 1-12.5 7.5L3 20.5l1.5-5.2A8.5 8.5 0 1 1 21 11.5z"/><path d="M9.5 9.2c.3-.6.7-.6 1-.3l.8 1c.2.3.1.7-.1.9l-.4.4c.5 1 1.4 1.9 2.4 2.4l.4-.4c.2-.2.6-.3.9-.1l1 .8c.3.3.3.7-.3 1-.9.5-2.2.3-3.7-.8-1.4-1-2.5-2.3-2.8-3.4-.2-.7-.1-1.2.8-1.5z" fill="currentColor" stroke="none"/></svg>`;
const WA_DOT_SVG = `<svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor"><path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2z"/></svg>`;
const USERS_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm-7 0a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm0 2c-2.7 0-8 1.3-8 4v2h16v-2c0-2.7-5.3-4-8-4zm7 0c-.3 0-.7 0-1 .1 1.2.8 2 2 2 3.4V19h6v-2c0-2.3-4.6-4-7-4z"/></svg>`;

function studentAvatarSvg(userId) {
  const palette = {
    aastha: { bg: '#fff0e6', ring: '#ffd2b8', fg: '#ff5200' },
    namitha: { bg: '#e8f8f0', ring: '#b8ebd1', fg: '#169867' },
    rohan: { bg: '#eaf1ff', ring: '#c6d8ff', fg: '#2f5bd3' },
  };
  const p = palette[userId] ?? palette.aastha;
  return `<svg width="42" height="42" viewBox="0 0 42 42" fill="none" aria-hidden="true">
    <circle cx="21" cy="21" r="21" fill="${p.bg}"/>
    <circle cx="21" cy="15.5" r="5.6" fill="${p.fg}"/>
    <path d="M10.2 35.2c1.4-5.7 5.5-9.2 10.8-9.2s9.4 3.5 10.8 9.2a19.5 19.5 0 0 1-21.6 0Z" fill="${p.fg}"/>
  </svg>`;
}

function campusPoolCard(ps, slot) {
  const me = myPoolEntry();
  const activeCount = ps.activeCount;

  // Case 1: Nobody has started a campus pool yet (0 participants)
  if (!state.pool || activeCount === 0) {
    return `<div class="pool-live empty">
      <div class="part-hdr" style="border-bottom:0;padding-bottom:6px">
        <h3>Participants (0)</h3>
        <span class="part-spots">${slot.arriveBy} drop ${USERS_SVG}</span>
      </div>
      <div style="font-size:12.5px;color:var(--mute);margin-bottom:11px">No one has started the <b>${slot.arriveBy}</b> drop yet. Add dishes to open it with a ₹0-debit UPI Hold.</div>
      <div class="part-btns" style="margin-top:0">
        <button class="wa-outline" data-act="open-wa">${WA_SVG}<span>Share on WhatsApp</span></button>
        <button class="join-solid" data-act="join-pool">Start This Drop</button>
      </div>
    </div>`;
  }

  const parts = state.pool.participants;
  const spotsLeft = Math.max(0, 4 - activeCount);
  const rightMeta = state.pool.confirmed
    ? `<span style="color:var(--green-dark);font-weight:700">Batch locked ✓</span>`
    : spotsLeft > 0
      ? `${spotsLeft} more spot${spotsLeft === 1 ? '' : 's'} left ${USERS_SVG}`
      : `${money(Math.max(0, ps.min - ps.activeTotal))} to lock ${USERS_SVG}`;

  const rowsHtml = parts.map((p) => {
    const isMe = p.userId === state.userId;
    const dishLine = p.itemsText || summarizeLines(p.lines);
    const tapAct = isMe ? (p.status === 'cart' ? 'data-act="nav" data-to="cart"' : 'data-act="nav" data-to="tracking"') : '';
    return `<div class="part-row" ${tapAct ? `${tapAct} style="cursor:pointer"` : ''}>
      <div class="part-ava-wrap">
        <div class="part-ava">${studentAvatarSvg(p.userId)}</div>
        <span class="part-wa-dot">${WA_DOT_SVG}</span>
      </div>
      <div class="part-info">
        <div class="part-name">${p.name}${isMe ? ' <span style="font-size:11px;font-weight:600;color:var(--mute)">(You)</span>' : ''}</div>
        <div class="part-dish">${dishLine}</div>
      </div>
      <div class="part-right">
        <span class="part-price">${money(p.foodTotal)}</span>
        <span class="part-chev">›</span>
      </div>
    </div>`;
  }).join('');

  // Right orange button adapts cleanly to current user's state
  let primaryBtn;
  if (me && me.status !== 'cart') {
    primaryBtn = `<button class="join-solid" data-act="nav" data-to="tracking">${state.pool.confirmed ? `Locker #${me.bay}` : 'View UPI Hold'}</button>`;
  } else if (me) {
    primaryBtn = `<button class="join-solid" data-act="nav" data-to="cart">Place UPI Hold</button>`;
  } else {
    primaryBtn = `<button class="join-solid" data-act="join-pool">Join This Drop</button>`;
  }

  return `<div class="pool-live">
    <div class="part-hdr">
      <h3>Participants (${activeCount})</h3>
      <span class="part-spots">${rightMeta}</span>
    </div>
    <div class="part-list">${rowsHtml}</div>
    <div class="part-btns">
      <button class="wa-outline" data-act="open-wa">${WA_SVG}<span>Share on WhatsApp</span></button>
      ${primaryBtn}
    </div>
  </div>`;
}

function homeScreen() {
  const ps = livePoolSummary();
  const slot = activeSlot();
  const pct = ps.activeCount === 0
    ? 0
    : Math.min(100, (ps.activeTotal / ps.min) * 100);
  const progRight = ps.activeCount === 0
    ? `Be the 1st to start ${slot.arriveBy}`
    : ps.confirmed
      ? `Confirmed · ${ps.freeDeliveryUnlocked ? '₹0 fee unlocked' : `${ps.toFreeDelivery} more for ₹0 fee`}`
      : `${money(ps.activeTotal)} / ${money(ps.min)} min`;

  const q = state.search.trim().toLowerCase();
  const rests = data.restaurants.filter((r) => !q || r.name.toLowerCase().includes(q) || r.cuisines.some((c) => c.toLowerCase().includes(q)));

  const plumHeader = `<section class="plum-top">
    <div class="p-loc">
      <div>
        <div class="p-loc-name">NMIMS Campus <span style="font-size:13px;opacity:.8">›</span></div>
        <div class="p-loc-sub">NMIMS University, Jadcherla, Telangana · ${currentUser().name}</div>
      </div>
      ${plumMenuBtn()}
    </div>

    <div class="mode-tabs">
      <button class="mtab on" data-act="nav" data-to="home"><span class="ico">🍔</span>Food</button>
      <button class="mtab" data-act="nav" data-to="dineout"><span class="ico">🍽️</span>Dineout</button>
    </div>

    <div class="p-search-row">
      <div class="p-search">
        ${ICONS.search}
        <input id="home-search" placeholder="Try 'Paneer' or 'Burger'" value="${state.search.replace(/"/g, '&quot;')}">
        <button class="ai-chip" data-act="open-ai">✨ AI</button>
      </div>
      <button class="veg-box ${state.vegOnly ? 'on' : ''}" data-act="toggle-veg">
        <span class="lbl">VEG</span>
        <span class="vsw"><i></i></span>
      </button>
    </div>

    <div class="subnav">
      <button class="snav ${state.subnav === 'all' ? 'on' : ''}" data-act="subnav" data-id="all">${ICONS.grid}<span>All</span></button>
      <button class="snav ${state.subnav === 'offers' ? 'on' : ''}" data-act="subnav" data-id="offers">${ICONS.tag}<span>Offers</span></button>
      <button class="snav ${state.subnav === 'gatehub' ? 'on' : ''}" data-act="subnav" data-id="gatehub">${ICONS.locker}<span>Gate-Hub</span></button>
      <button class="snav ${state.subnav === 'latenight' ? 'on' : ''}" data-act="subnav" data-id="latenight">${ICONS.moon}<span>Past 10 PM</span></button>
    </div>

    <div class="promo-banner">
      <div class="promo-visual">
        <div class="plate left" data-act="open-rest" data-id="${HERO_SLIDES[heroIdx].leftRest}" title="Browse Four Seasons"><img id="hero-left-img" src="${HERO_SLIDES[heroIdx].left}" alt="Dish"></div>
        <div class="promo-mid">
          <div class="eyebrow">Campus Gate-Hub Locker</div>
          <h2>${slotHeadline(slot)}</h2>
          <span class="promo-cta"><span class="live-dot"></span><span id="hero-cd">${slotCountdown(slot.orderBy)}</span> · TILL ${slot.pickupUntil}</span>
        </div>
        <div class="plate right" data-act="open-rest" data-id="${HERO_SLIDES[heroIdx].rightRest}" title="Browse Pista House"><img id="hero-right-img" src="${HERO_SLIDES[heroIdx].right}" alt="Dish"></div>
      </div>
      <div class="slot-strip">
        ${(data.slots ?? []).map((s) => `<button class="sp ${s.id === slot.id ? 'on' : ''}" data-act="slot" data-id="${s.id}">
          <b>${s.arriveBy}${s.lateNight ? ' 🌙' : ''}</b>
          <small>${s.lateNight ? 'Till 11:30' : `By ${s.orderBy}`}</small>
        </button>`).join('')}
      </div>
      <div class="hero-prog"><span><span class="live-dot" style="margin-right:5px"></span><b>${ps.activeCount}</b> hosteler${ps.activeCount === 1 ? '' : 's'} in drop</span><span>${progRight}</span></div>
      <div class="bar"><i style="width:${pct}%"></i></div>
    </div>
  </section>`;

  // Horizontal "Top rated near you" photo cards (Exact Screenshot 1!)
  const topCards = rests.map((r) => {
    const lowest = (data.menus[r.id] ?? []).reduce((mn, m) => Math.min(mn, m.campusPrice), Infinity);
    const label = r.partner && Number.isFinite(lowest)
      ? `<small>ITEMS</small>AT ₹${lowest}`
      : `<small>CAMPUS</small>SOON`;
    const isFav = state.favRests.includes(r.id);
    return `<div class="tcard ${r.partner ? '' : 'off'}" ${r.partner ? `data-act="open-rest" data-id="${r.id}"` : ''}>
      <div class="timg">
        ${imgTag(r.imageUrl, localRestImg(r), r.name)}
        <button class="heart-btn ${isFav ? 'on' : ''}" data-act="fav-rest" data-id="${r.id}" title="Favourite">${isFav ? '♥' : '♡'}</button>
        <div class="tprice">${label}</div>
      </div>
      <div class="tname">${r.name}</div>
      <div class="tmeta"><span class="star">★</span> ${r.avgRating} · ${r.deliveryTimeRange.toLowerCase()}</div>
      <div class="tcuis">${r.cuisines[0]} · ${r.distanceKm} km</div>
    </div>`;
  }).join('');

  // Quick Dish Cravings strip (visual dish photos right on home!)
  const picks = allMenuItems(data).filter((m) => m.bestseller && (!state.vegOnly || m.veg)).slice(0, 6);
  const dishStrip = picks.map((m) => `<div class="cym-card">
    <div class="cym-img">
      ${imgTag(m.imageUrl, localDishImg(m), m.name)}
      ${tileQtyControl(m.id)}
    </div>
    <div class="cym-name"><span class="${m.veg ? 'veg' : 'nv'}" style="width:11px;height:11px"></span><span>${m.name}</span></div>
    <div class="cym-price">${money(m.campusPrice)} <span style="text-decoration:line-through;color:var(--mute);font-size:10.5px;font-weight:500">${money(m.appPrice)}</span></div>
  </div>`).join('');

  // Full vertical restaurant cards
  const vCards = rests.map((r) => `<div class="rcard ${r.partner ? '' : 'off'}" ${r.partner ? `data-act="open-rest" data-id="${r.id}"` : ''}>
    <div class="rthumb">${imgTag(r.imageUrl, localRestImg(r), r.name)}<div class="rbadge">${r.partner ? 'CAMPUS PRICE<small>NO 33% MARKUP</small>' : 'JOINING SOON'}</div></div>
    <div class="rinfo">
      <div class="rname">${r.name}</div>
      <div class="tmeta" style="margin-bottom:3px"><span class="star">★</span> ${r.avgRating} · ${r.distanceKm} km · ${r.costForTwo} for two</div>
      <div class="tcuis" style="margin-bottom:6px">${r.cuisines.join(', ')}</div>
      <span class="rtag ${r.partner ? '' : 'soon'}">${r.partner ? `Order for ${slot.arriveBy} Drop →` : 'Joining soon'}</span>
    </div>
  </div>`).join('');

  const splitBar = `<div class="home-split">
    <button class="${state.homeSplit === 'explore' ? 'on' : ''}" data-act="home-split" data-id="explore">Explore Food</button>
    <button class="${state.homeSplit === 'drop' ? 'on' : ''}" data-act="home-split" data-id="drop">Active Campus Drop (${ps.activeCount})</button>
  </div>`;

  let mainBody;
  if (state.subnav === 'latenight') {
    const nightDishes = allMenuItems(data)
      .filter((m) => (!state.vegOnly || m.veg) && (m.restaurantId === '1385917' || m.bestseller))
      .slice(0, 6);
    const nightStrip = nightDishes.map((m) => `<div class="cym-card">
      <div class="cym-img">${imgTag(m.imageUrl, localDishImg(m), m.name)}${tileQtyControl(m.id)}</div>
      <div class="cym-name"><span class="${m.veg ? 'veg' : 'nv'}" style="width:11px;height:11px"></span><span>${m.name}</span></div>
      <div class="cym-price">${money(m.campusPrice)} <span style="text-decoration:line-through;color:var(--mute);font-size:10.5px;font-weight:500">${money(m.appPrice)}</span></div>
    </div>`).join('');
    mainBody = `<div class="hold-banner">
        <div class="hold-pill done">🌙 Past-10 PM Monopoly · Heated at 65°C</div>
        <h3 style="margin:0 0 4px;font-size:16.5px">10:15 PM Main Gate Heated Locker</h3>
        <p style="margin:0;font-size:12px;color:#cfd4e2;line-height:1.45">Offline phone bulk closes at 10 PM. Order by <b>9:00 PM</b> while kitchens are open—rider loads outside wall, you scan QR inside campus anytime till <b>11:30 PM</b>.</p>
      </div>

      ${campusPoolCard(ps, slot)}

      <div class="sec-title"><span>Late-Night Cravings</span><small>Burgers, Rolls &amp; Curries</small></div>
      <div class="card" style="padding:12px"><div class="hscroll dish-grid">${nightStrip}</div></div>`;
  } else {
    const tabBody = state.homeSplit === 'drop'
      ? `${campusPoolCard(ps, slot)}
        <div class="sec-title"><span>Quick add to this drop</span><button style="border:0;background:transparent;color:var(--orange-deep);font-size:12px;font-weight:800;cursor:pointer;padding:0" data-act="home-split" data-id="explore">Explore all →</button></div>
        <div class="card" style="padding:12px"><div class="hscroll dish-grid">${dishStrip}</div></div>`
      : `<div class="sec-title"><span>Top rated near you</span><small>Gate-Hub route</small></div>
        <div class="hscroll top-grid">${topCards}</div>

        <div class="sec-title"><span>Popular campus dishes</span><small>Campus Menu Price</small></div>
        <div class="card" style="padding:12px"><div class="hscroll dish-grid">${dishStrip}</div></div>

        <div class="sec-title"><span>Restaurants on tonight's drop</span></div>
        <div class="rest-grid">${vCards}</div>`;
    mainBody = `${splitBar}${tabBody}`;
  }

  return `${plumHeader}<div class="content">
    ${mainBody}
  </div>`;
}

function offersScreen() {
  const f = state.offersFilter;
  const partners = partnerRests();
  const dealDishes = [...allMenuItems(data)]
    .filter((m) => !state.vegOnly || m.veg)
    .sort((a, b) => (b.appPrice - b.campusPrice) - (a.appPrice - a.campusPrice))
    .slice(0, 6);

  const vouchers = [
    { code: 'GATEHUB0', tag: 'MOST POPULAR', title: '₹0 Delivery Fee on Gate-Hub', sub: 'Auto-unlocks when 10+ NMIMS hostelers join a slot' },
    { code: 'CAMPUS5', tag: 'GROUP TIER', title: 'Extra 5% Off Campus Menu', sub: 'Stacks with zero-markup pricing at 15+ students' },
    { code: 'NMIMS50', tag: 'FIRST DROP', title: 'Flat ₹50 Cashback to Swiggy Money', sub: 'Valid on your first UPI Hold campus drop above ₹299' },
    { code: 'DINEOUT20', tag: 'WEEKEND', title: 'Flat 20% Off Town Dining', sub: 'Valid on Jadcherla weekend tables via Swiggy Dineout' },
  ];

  const showCampus = f === 'all' || f === 'campus';
  const showVouchers = f === 'all' || f === 'vouchers';
  const showDineout = f === 'all' || f === 'dineout';

  return `<section class="offers-hero">
    <div class="offers-topbar">
      <div style="display:flex;align-items:center;gap:10px">
        <button class="back-btn" style="background:rgba(255,255,255,.16);color:#fff" data-act="nav" data-to="home">←</button>
        <div>
          <div style="font-size:17px;font-weight:900;line-height:1.15">Offers &amp; Deals</div>
          <div style="font-size:11.5px;color:#ffd8cc">NMIMS Campus · Gate-Hub Exclusive</div>
        </div>
      </div>
      ${plumMenuBtn()}
    </div>
    <div class="offers-banner">
      <div>
        <div class="offers-pill">ZERO 33% MARKUP</div>
        <h2>Save up to ₹180 per Campus Drop</h2>
        <p>Verified printed-menu pricing + pooled ₹0 delivery beyond 7 km</p>
      </div>
      <div class="offers-pct">%</div>
    </div>
    <div class="offers-chips">
      <button class="ochip ${f === 'all' ? 'on' : ''}" data-act="offers-filter" data-id="all">All Offers</button>
      <button class="ochip ${f === 'campus' ? 'on' : ''}" data-act="offers-filter" data-id="campus">Campus Drops</button>
      <button class="ochip ${f === 'vouchers' ? 'on' : ''}" data-act="offers-filter" data-id="vouchers">Vouchers</button>
      <button class="ochip ${f === 'dineout' ? 'on' : ''}" data-act="offers-filter" data-id="dineout">Dineout</button>
    </div>
  </section>

  <div class="content">
    ${showCampus ? `<div class="card">
      <div class="one-banner" style="margin-bottom:0">
        <div>
          <div class="one-logo">one <span style="font-weight:700;font-size:12.5px">Student Rewards</span></div>
          <div style="font-size:11.5px;color:#5a3a2c;margin-top:2px">₹0 delivery past 7 km on Gate-Hub · ₹1 for 3 months</div>
        </div>
        <button class="one-btn ${state.studentOne ? 'on' : ''}" data-act="toggle-one-btn">${state.studentOne ? 'Active ✓' : 'Activate ₹1'}</button>
      </div>
    </div>

    <div class="sec-title"><span>Restaurant Price-Drop Deals</span><small>Campus Menu Rate</small></div>
    <div class="rest-grid">
      ${partners.map((r) => {
        const items = data.menus[r.id] ?? [];
        const maxSave = items.reduce((mx, m) => Math.max(mx, m.appPrice - m.campusPrice), 0);
        return `<div class="rcard" data-act="open-rest" data-id="${r.id}">
          <div class="rthumb">${imgTag(r.imageUrl, localRestImg(r), r.name)}<div class="rbadge">SAVE UP TO ₹${maxSave}<small>NO APP MARKUP</small></div></div>
          <div class="rinfo">
            <div class="rname">${r.name}</div>
            <div class="tmeta" style="margin-bottom:3px"><span class="star">★</span> ${r.avgRating} · ${r.distanceKm} km · ${r.costForTwo} for two</div>
            <div class="tcuis" style="margin-bottom:6px">${r.cuisines.join(', ')}</div>
            <span class="rtag">Claim Campus Menu →</span>
          </div>
        </div>`;
      }).join('')}
    </div>

    <div class="sec-title"><span>Biggest Dish Savings</span><small>Tap + to add</small></div>
    <div class="card" style="padding:12px"><div class="hscroll dish-grid">${dealDishes.map((m) => `<div class="cym-card">
      <div class="cym-img">${imgTag(m.imageUrl, localDishImg(m), m.name)}${tileQtyControl(m.id)}</div>
      <div class="cym-name"><span class="${m.veg ? 'veg' : 'nv'}" style="width:11px;height:11px"></span><span>${m.name}</span></div>
      <div class="cym-price">${money(m.campusPrice)} <span style="font-size:10px;color:var(--green-dark);font-weight:800">SAVE ${money(m.appPrice - m.campusPrice)}</span></div>
    </div>`).join('')}</div></div>` : ''}

    ${showVouchers ? `<div class="sec-title"><span>Campus Coupons &amp; Vouchers</span><button style="border:0;background:transparent;color:var(--orange-deep);font-size:12px;font-weight:800;cursor:pointer;padding:0" data-act="acc-jump" data-page="vouchers">Scratch &amp; Win →</button></div>
    <div class="voucher-stack">
      ${vouchers.map((v) => `<div class="vcard">
        <div class="vcard-l">
          <span class="vcard-tag">${v.tag}</span>
          <div class="vcard-title">${v.title}</div>
          <div class="vcard-sub">${v.sub}</div>
          <span class="vcard-code">${v.code}</span>
        </div>
        <button class="add-outline" style="padding:7px 13px;font-size:12px;flex-shrink:0" data-act="copy-voucher" data-id="${v.code}">${state.copiedVoucher === v.code ? 'Copied ✓' : 'Copy'}</button>
      </div>`).join('')}
    </div>
    <div class="scratch-cta" data-act="acc-jump" data-page="vouchers">
      <div>
        <div style="font-size:14px;font-weight:900">🎁 Scratch &amp; Win Campus Rewards</div>
        <div style="font-size:11.5px;opacity:.9;margin-top:2px">Unlock bonus cashback, ₹0 delivery &amp; student travel vouchers</div>
      </div>
      <span style="font-size:18px;font-weight:800">›</span>
    </div>` : ''}

    ${showDineout ? `<div class="sec-title"><span>Weekend Dineout Offers</span><button style="border:0;background:transparent;color:var(--orange-deep);font-size:12px;font-weight:800;cursor:pointer;padding:0" data-act="nav" data-to="dineout">View all →</button></div>
    <div class="rest-grid">
      ${(data.dineoutDeals ?? []).map((d, idx) => `<div class="rcard" data-act="nav" data-to="dineout">
        <div class="rthumb">${imgTag(null, idx === 0 ? '/img/chicken-curry.jpg?v=4' : '/img/burger.jpg?v=4', d.name)}<div class="rbadge">DINEOUT<small>STUDENT DEAL</small></div></div>
        <div class="rinfo">
          <div class="rname">${d.name}</div>
          <div class="tcuis" style="margin-bottom:4px">${d.area} · ${d.slot}</div>
          <div style="font-size:12px;font-weight:700;color:var(--green-dark);margin-bottom:6px">${d.deal}</div>
          <span class="rtag">Reserve Table →</span>
        </div>
      </div>`).join('')}
    </div>` : ''}
  </div>`;
}

function menuScreen() {
  const slot = activeSlot();
  const partners = partnerRests();
  const q = state.search.trim().toLowerCase();

  // No restaurant picked yet -> show Choose a Restaurant picker!
  if (!state.activeRest) {
    const rests = data.restaurants.filter((r) => !q || r.name.toLowerCase().includes(q) || r.cuisines.some((c) => c.toLowerCase().includes(q)));
    return `<header class="hdr">
      <div class="loc">
        <button class="back-btn" data-act="nav" data-to="home">←</button>
        <div>
          <div class="loc-title">Choose a Restaurant</div>
          <div class="loc-sub">${slot.label} · Campus Menu Pricing</div>
        </div>
      </div>
      <button class="ai-chip" data-act="open-ai">✨ Ask AI</button>
    </header>
    <div class="search-wrap">
      <div class="search-bar">${ICONS.search}<input id="menu-search" placeholder="Search restaurants or cuisines..." value="${state.search.replace(/"/g, '&quot;')}"></div>
    </div>
    <div class="content">
      <div class="sec-title"><span>Select a restaurant to browse menu</span></div>
      ${rests.map((r) => {
        const count = (data.menus[r.id] ?? []).length;
        const lowest = (data.menus[r.id] ?? []).reduce((mn, m) => Math.min(mn, m.campusPrice), Infinity);
        return `<div class="rcard ${r.partner ? '' : 'off'}" ${r.partner ? `data-act="open-rest" data-id="${r.id}"` : ''}>
          <div class="rthumb">${imgTag(r.imageUrl, localRestImg(r), r.name)}<div class="rbadge">${r.partner && Number.isFinite(lowest) ? `ITEMS<small>FROM ₹${lowest}</small>` : 'JOINING SOON'}</div></div>
          <div class="rinfo">
            <div class="rname">${r.name}</div>
            <div class="tmeta" style="margin-bottom:3px"><span class="star">★</span> ${r.avgRating} · ${r.distanceKm} km · ${r.costForTwo} for two</div>
            <div class="tcuis" style="margin-bottom:6px">${r.cuisines.join(', ')}${count ? ` · ${count} dishes` : ''}</div>
            <span class="rtag ${r.partner ? '' : 'soon'}">${r.partner ? 'View Menu →' : 'Coming soon'}</span>
          </div>
        </div>`;
      }).join('')}
    </div>`;
  }

  const rest = partners.find((r) => r.id === state.activeRest) ?? partners[0];
  let items = data.menus[rest.id] ?? [];
  if (state.vegOnly) items = items.filter((m) => m.veg);
  if (q) items = items.filter((m) => m.name.toLowerCase().includes(q));

  const hdr = `<header class="hdr">
    <div class="loc">
      <button class="back-btn" data-act="menu-back">←</button>
      <div>
        <div class="loc-title">${rest.name}</div>
        <div class="loc-sub">${slot.label} · ${rest.distanceKm} km · ★ ${rest.avgRating}</div>
      </div>
    </div>
    <button class="ai-chip" data-act="open-ai">✨ Ask AI</button>
  </header>
  <div class="search-wrap">
    <div class="search-bar">${ICONS.search}<input id="menu-search" placeholder="Search in ${rest.name}..." value="${state.search.replace(/"/g, '&quot;')}"></div>
  </div>`;

  const filters = `<div class="filter-row">
    ${partners.map((r) => `<button class="fpill ${r.id === rest.id ? 'on' : ''}" data-act="tab" data-id="${r.id}">${r.name.replace(' Restaurant', '').replace(' Tea & Bakery', '')}</button>`).join('')}
    <button class="fpill ${state.vegOnly ? 'veg-on' : ''}" data-act="toggle-veg"><span class="veg"></span> Pure Veg</button>
  </div>`;

  const dishRows = items.map((m) => {
    const qty = qtyOf(m.id);
    const save = m.appPrice - m.campusPrice;
    return `<div class="mitem">
      <div class="mleft">
        <div class="mflags">
          <span class="${m.veg ? 'veg' : 'nv'}"></span>
          ${m.bestseller ? '<span class="best-lbl">★ Bestseller</span>' : ''}
          <button class="dish-heart ${state.favDishes.includes(m.id) ? 'on' : ''}" data-act="fav-dish" data-id="${m.id}" title="Favourite">${state.favDishes.includes(m.id) ? '♥' : '♡'}</button>
        </div>
        <div class="mname">${m.name}</div>
        <div class="mprice"><span class="now">${money(m.campusPrice)}</span><span class="was">${money(m.appPrice)}</span></div>
        ${save > 0 ? `<div class="msave">Save ${money(save)} with Gate-Hub</div>` : ''}
      </div>
      <div class="mright">
        <div class="mimg">${imgTag(m.imageUrl, localDishImg(m), m.name)}</div>
        <div class="add-box">
          ${qty === 0
            ? `<button class="add-btn" data-act="inc" data-id="${m.id}">ADD</button>`
            : `<div class="step"><button data-act="dec" data-id="${m.id}">−</button><span>${qty}</span><button data-act="inc" data-id="${m.id}">+</button></div>`}
        </div>
      </div>
    </div>`;
  }).join('');

  return `${hdr}<div class="content">
    ${filters}
    ${rest.estimatedPrices ? '<div class="note" style="text-align:left">Campus prices for Pista House are estimated (~25% below app; to verify in pilot).</div>' : ''}
    <div class="menu-list">${dishRows || '<div class="note" style="padding:20px">No matching dishes.</div>'}</div>
  </div>`;
}

// Checkout Screen — Pixel-matched to user's Screenshots 2 & 3!
function cartScreen() {
  const slot = activeSlot();
  const hdr = `<header class="hdr">
    <div class="loc">
      <button class="back-btn" data-act="nav" data-to="menu">←</button>
      <div>
        <div class="loc-title">Campus Gate-Hub · ${slot.arriveBy}</div>
        <div class="loc-sub">➤ NMIMS Campus | Jadcherla, Telangana ▾</div>
      </div>
    </div>
    ${whiteDotsBtn()}
  </header>`;

  if (!state.lines.length) {
    return `${hdr}<div class="content" style="padding-bottom:84px">
      <div class="card" style="text-align:center;padding:22px 14px">
        <div style="font-size:30px;margin-bottom:6px">🛍️</div>
        <h3 style="margin:0 0 4px">Your Gate-Hub cart is empty</h3>
        <p style="font-size:12.5px;color:var(--mute);margin:0">Choose a restaurant below to pick dishes for tonight's <b>${slot.arriveBy}</b> drop.</p>
      </div>
      <div class="sec-title"><span>Choose a restaurant</span></div>
      ${data.restaurants.map((r) => `<div class="rcard ${r.partner ? '' : 'off'}" ${r.partner ? `data-act="open-rest" data-id="${r.id}"` : ''}>
        <div class="rthumb">${imgTag(r.imageUrl, localRestImg(r), r.name)}<div class="rbadge">${r.partner ? 'CAMPUS PRICE<small>SOLO ORDER</small>' : 'JOINING SOON'}</div></div>
        <div class="rinfo">
          <div class="rname">${r.name}</div>
          <div class="tmeta" style="margin-bottom:3px"><span class="star">★</span> ${r.avgRating} · ${r.distanceKm} km · ${r.costForTwo} for two</div>
          <div class="tcuis" style="margin-bottom:6px">${r.cuisines.join(', ')}</div>
          <span class="rtag ${r.partner ? '' : 'soon'}">${r.partner ? 'View Menu →' : 'Coming soon'}</span>
        </div>
      </div>`).join('')}
    </div>`;
  }

  const ps = livePoolSummary();
  const c = compare(data, state.lines, Math.max(1, ps.students), state.studentOne);
  const isGateHub = state.deliveryMode === 'gatehub';
  const extraModeFee = state.deliveryMode === 'express' ? 24 : 0;
  const activeDelivery = isGateHub ? c.runFeeShare : (c.swiggyFee + extraModeFee);
  const activeFood = isGateHub ? c.foodAfterDiscount : c.app;
  const gst = activeFood * data.run.otherChargesRate;
  const toPay = activeFood + activeDelivery + gst + state.tip;
  const totalSaved = Math.max(0, c.swiggyToday - (toPay - state.tip));
  const menuSaved = c.app - c.campus;
  const isFirst = !state.pool || ps.committedCount === 0;
  const ctaLabel = !isGateHub
    ? `Pay ${money(toPay)}`
    : ps.wouldConfirm
      ? (isFirst ? `Hold & Lock ${slot.arriveBy} (${money(toPay)})` : `Authorise UPI & Lock Batch (${money(toPay)})`)
      : (isFirst ? `UPI Hold ${money(toPay)} · Start ${slot.arriveBy}` : `UPI Hold ${money(toPay)} · Join ${slot.arriveBy}`);

  const itemRows = state.lines.map((l) => {
    const it = item(l.id);
    const unit = isGateHub ? it.campusPrice : it.appPrice;
    return `<div class="citem">
      <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1">
        <span class="${it.veg ? 'veg' : 'nv'}"></span>
        <div style="min-width:0">
          <div style="font-size:13.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${it.name}</div>
          <small style="color:var(--mute);font-size:11px">${it.restaurantName.split(' ')[0]}</small>
        </div>
      </div>
      <div class="cstep"><button data-act="dec" data-id="${l.id}">−</button><span>${l.qty}</span><button data-act="inc" data-id="${l.id}">+</button></div>
      <div style="text-align:right;min-width:48px">
        ${isGateHub ? `<div style="font-size:10.5px;color:var(--mute);text-decoration:line-through">${money(it.appPrice * l.qty)}</div>` : ''}
        <div style="font-weight:800;font-size:13.5px">${money(unit * l.qty)}</div>
      </div>
    </div>`;
  }).join('');

  // Complete Your Meal suggestions (stays visible so user can +/- quantity right on the tile)
  const pool = allMenuItems(data);
  const cymItems = (state.cymTab === 'snacks'
    ? pool.filter((m) => m.restaurantId === '1385917')
    : state.cymTab === 'curries'
      ? pool.filter((m) => m.restaurantId === '1234390')
      : [...pool.filter((m) => m.bestseller), ...pool.filter((m) => !m.bestseller)]).slice(0, 6);

  return `${hdr}
  ${totalSaved > 0 ? `<div class="save-strip">✦ ${money(totalSaved)} saved! On this Gate-Hub order</div>` : `<div class="save-strip warn">⚠️ Standard 11 km solo delivery adds 33–44% menu markup + ${money2(activeDelivery)} fee &amp; misses the 10:00 PM Main Gate cutoff. Switch to <b>Gate-Hub Locker</b> below.</div>`}
  <div class="content cart-content" style="padding-top:10px;padding-bottom:96px">
  <div class="cart-grid">
  <div class="cart-main">
    <!-- DELIVERY TYPE | TIP | INSTRUCTIONS CARD -->
    <div class="card c-deliv">
      <div class="seg-tabs">
        <button class="seg-tab ${state.segTab === 'type' ? 'on' : ''}" data-act="segtab" data-id="type">Delivery Type</button>
        <button class="seg-tab ${state.segTab === 'tip' ? 'on' : ''}" data-act="segtab" data-id="tip">Tip${state.tip ? ` (₹${state.tip})` : ''}</button>
        <button class="seg-tab ${state.segTab === 'instructions' ? 'on' : ''}" data-act="segtab" data-id="instructions">Instructions</button>
      </div>

      ${state.segTab === 'type' ? `
      <div class="dtype ${state.deliveryMode === 'gatehub' ? 'on' : ''}" style="${isGateHub ? 'border-bottom:0;padding-bottom:7px' : ''}" data-act="dmode" data-id="gatehub">
        <div style="display:flex;gap:10px">
          <span class="radio"></span>
          <div>
            <div class="dname">Gate-Hub Locker · ${c.runFeeShare === 0 ? 'FREE' : money2(c.runFeeShare)}</div>
            <div class="dsub">Main Gate heated locker · Warm till ${slot.pickupUntil}</div>
          </div>
        </div>
        <div class="deta">${slot.arriveBy}</div>
      </div>
      ${isGateHub ? `<div class="ck-slots">
        ${(data.slots ?? []).map((s) => `<button class="ck-slot ${s.id === slot.id ? 'on' : ''}" data-act="slot" data-id="${s.id}">
          <b>${s.arriveBy}</b><small>${s.lateNight ? 'Past 10 PM' : `By ${s.orderBy}`}</small>
        </button>`).join('')}
      </div>` : ''}

      <div class="dtype ${state.deliveryMode === 'standard' ? 'on' : ''}" data-act="dmode" data-id="standard">
        <div style="display:flex;gap:10px">
          <span class="radio"></span>
          <div>
            <div class="dname">Standard · ${money2(c.swiggyFee)}</div>
            <div class="dsub">11 km solo · Gate closes 10 PM</div>
          </div>
        </div>
        <div class="deta">45–55 min</div>
      </div>
      ${state.deliveryMode === 'standard' ? `<div class="gate-warn"><b>Gate locks at 10:00 PM:</b> Select <b>Gate-Hub Locker</b> above for warm pickup till 11:30 PM.</div>` : ''}

      <div class="dtype ${state.deliveryMode === 'express' ? 'on' : ''}" data-act="dmode" data-id="express">
        <div style="display:flex;gap:10px">
          <span class="radio"></span>
          <div>
            <div class="dname">Express ⚡ · <span style="text-decoration:line-through;color:var(--mute);font-weight:500">₹29</span> ₹24</div>
            <div class="dsub">Fastest solo + distance fee</div>
          </div>
        </div>
        <div class="deta">40–50 min</div>
      </div>` : state.segTab === 'tip' ? `
      <div style="font-size:12.5px;color:var(--mute)">100% of your tip goes directly to the Campus Gate-Hub rider.</div>
      <div class="tip-row">
        ${[0, 10, 20, 30].map((v) => `<button class="tip-pill ${state.tip === v ? 'on' : ''}" data-act="tip" data-val="${v}">${v === 0 ? 'None' : `₹${v}`}</button>`).join('')}
      </div>` : `
      <div style="font-size:12.5px;color:var(--mute);margin-bottom:6px">Gate-Hub Locker Instructions</div>
      <div class="good" style="font-size:12px">🔒 ${state.instruction}</div>`}
    </div>

    <!-- SAVINGS CORNER (Clean 3-Row Swiggy Layout) -->
    <div class="card c-save">
      <div class="card-label">Savings Corner</div>
      <div class="sc-row">
        <div style="display:flex;align-items:center;gap:10px;min-width:0">
          <span class="sc-ico">%</span>
          <div style="min-width:0"><b>Campus Menu Price</b><div style="font-size:11.5px;color:var(--mute)">Save ${money(menuSaved)} · No app markup</div></div>
        </div>
        <span style="color:${isGateHub ? 'var(--green-dark)' : 'var(--mute)'};font-weight:800;font-size:12px;white-space:nowrap">${isGateHub ? '✓ Applied' : 'Gate-Hub'}</span>
      </div>

      <div class="sc-row" style="flex-direction:column;align-items:stretch;gap:0">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;cursor:pointer" data-act="toggle-pool-roster">
            <span class="sc-ico" style="background:var(--green)">⚡</span>
            <div style="min-width:0">
              <b>${slot.arriveBy} Pool · ${ps.students} joined</b>
              <div style="font-size:11.5px;color:var(--mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${(state.pool?.participants ?? []).map((p) => p.name).join(', ') || currentUser().name} · ${money(ps.total)}/${money(ps.min)} <span style="color:var(--orange-deep);font-weight:700">${state.poolExpanded ? '▴' : '▾'}</span></div>
            </div>
          </div>
          <button class="add-outline wa" data-act="open-wa">${WA_SVG}<span>Invite</span></button>
        </div>
        ${state.poolExpanded && state.pool?.participants?.length ? renderPoolRoster(state.pool.participants) : ''}
      </div>

      <div class="sc-row">
        <div style="display:flex;align-items:center;gap:10px;min-width:0">
          <span class="sc-ico one">one</span>
          <div style="min-width:0"><b>Swiggy Student One</b><div style="font-size:11.5px;color:var(--mute)">₹0 delivery past 7 km · ₹1 / 3 mo</div></div>
        </div>
        <button class="add-outline ${state.studentOne ? 'on' : ''}" data-act="toggle-one-btn">${state.studentOne ? 'Added' : 'Add'}</button>
      </div>
    </div>

    <!-- COMPLETE YOUR MEAL -->
    <div class="card c-meal">
      <div class="card-label">Complete Your Meal</div>
      <div class="filter-row" style="margin-bottom:10px">
        <button class="fpill ${state.cymTab === 'popular' ? 'on' : ''}" data-act="cym" data-id="popular">Popular</button>
        <button class="fpill ${state.cymTab === 'snacks' ? 'on' : ''}" data-act="cym" data-id="snacks">Burgers &amp; Rolls</button>
        <button class="fpill ${state.cymTab === 'curries' ? 'on' : ''}" data-act="cym" data-id="curries">Curries</button>
      </div>
      <div class="hscroll">
        ${cymItems.map((m) => `<div class="cym-card">
          <div class="cym-img">${imgTag(m.imageUrl, localDishImg(m), m.name)}${tileQtyControl(m.id)}</div>
          <div class="cym-name"><span class="${m.veg ? 'veg' : 'nv'}" style="width:11px;height:11px"></span><span>${m.name}</span></div>
          <div class="cym-price">${money(m.campusPrice)}</div>
        </div>`).join('')}
      </div>
    </div>
  </div>

  <div class="cart-side">
    <!-- Main Cart Card -->
    <div class="card c-items">
      <div class="one-banner">
        <div>
          <div class="one-logo">one <span style="font-weight:700;font-size:12.5px">Student Rewards</span></div>
          <div style="font-size:11.5px;color:#5a3a2c;margin-top:2px">₹0 delivery beyond 7 km on Gate-Hub ›</div>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          <button class="one-btn ${state.studentOne ? 'on' : ''}" data-act="toggle-one-btn">${state.studentOne ? 'Active ✓' : 'Activate'}</button>
          <b style="font-size:12.5px;color:#3d4152">₹1</b>
        </div>
      </div>
      ${itemRows}
      <div class="c-actions">
        <button class="c-pill" data-act="nav" data-to="menu">+ Add Items</button>
        <button class="c-pill" data-act="open-ai">✨ Ask AI</button>
        <button class="c-pill" data-act="toggle-cutlery">${state.cutlery ? '☑' : '☐'} Cutlery Needed</button>
      </div>
    </div>

    <!-- TO PAY EXPANDABLE CARD -->
    <div class="card c-pay">
      <div class="topay-hdr" data-act="toggle-bill">
        <div style="display:flex;align-items:center;gap:10px">
          <div class="receipt-ico">₹</div>
          <div>
            <div style="font-size:15px;font-weight:800">To Pay ${totalSaved > 0 ? `<span style="text-decoration:line-through;color:var(--mute);font-weight:500;font-size:13px">${money(c.swiggyToday)}</span> ` : ''}${money2(toPay)}</div>
            ${totalSaved > 0 ? `<div style="font-size:12px;color:var(--green-dark);font-weight:700">${money(totalSaved)} saved on the total!</div>` : '<div style="font-size:11.5px;color:var(--red);font-weight:700">Switch to Gate-Hub to save 33–44%</div>'}
          </div>
        </div>
        <span style="font-size:18px;color:var(--mute)">${state.billOpen ? '▴' : '▾'}</span>
      </div>
      ${state.billOpen ? `<div style="margin-top:10px;border-top:1px solid var(--line);padding-top:8px">
        <div class="row"><span>Item Total</span><span>${money(isGateHub ? c.campus : c.app)}</span></div>
        ${isGateHub && c.discount > 0 ? `<div class="row" style="color:var(--green-dark);font-weight:700"><span>15+ Hosteler Unlock (5% off)</span><span>−${money2(c.discount)}</span></div>` : ''}
        <div class="row"><span>Delivery Fee | ${data.run.distanceKm} kms</span><span style="${activeDelivery === 0 ? 'color:var(--green);font-weight:800' : ''}">${activeDelivery === 0 ? 'FREE' : money2(activeDelivery)}</span></div>
        ${state.tip ? `<div class="row"><span>Delivery Tip</span><span>${money2(state.tip)}</span></div>` : ''}
        <div class="row mute"><span>GST &amp; Platform Charges</span><span>${money2(gst)}</span></div>
        <div class="row tot"><span>To Pay</span><span>${money2(toPay)}</span></div>
        <table>
          <tr><th>Compare</th><th>Swiggy Now</th><th>Phone Bulk</th><th>Gate-Hub</th></tr>
          <tr><td>Total</td><td>${money(c.swiggyToday)}</td><td>${money(c.campus)}</td><td class="best">${money2(c.campusRun + c.foodAfterDiscount * data.run.otherChargesRate)}</td></tr>
          <tr><td>Past 10 PM</td><td class="bad">Closed</td><td class="bad">Closed</td><td class="best">Till 11:30</td></tr>
          <tr><td>Order solo</td><td>Yes</td><td class="bad">₹2k min</td><td class="best">Yes</td></tr>
        </table>
      </div>` : ''}
    </div>

    <div class="cancel-note"><b>UPI Hold Guarantee:</b> Authorising your UPI Hold reserves your share for the <b>${slot.arriveBy}</b> drop with <b>₹0 debited now</b>. Funds capture only once the ₹1,000 campus batch locks—otherwise auto-released before ${slot.orderBy}.</div>
  </div>
  </div>
  </div>

  <div class="pay-bar">
    <button class="pay-method-btn" data-act="open-payment">
      <div style="font-size:10px;color:var(--mute);font-weight:700">${isGateHub ? 'PAY USING ▴ · UPI HOLD' : 'PAY USING ▴'}</div>
      <div style="font-size:13.5px;font-weight:800;color:var(--ink)">${state.payMethod}</div>
    </button>
    <button class="pay-cta" style="font-size:14px" data-act="open-payment">${ctaLabel}</button>
  </div>`;
}

function dineoutScreen() {
  const deals = data.dineoutDeals ?? [];
  return `<section class="plum-top" style="padding-bottom:16px">
    <div class="p-loc">
      <div>
        <div class="p-loc-name">NMIMS Campus <span style="font-size:13px;opacity:.8">›</span></div>
        <div class="p-loc-sub">Weekend Dineout · Jadcherla Town</div>
      </div>
      ${plumMenuBtn()}
    </div>
    <div class="mode-tabs">
      <button class="mtab" data-act="nav" data-to="home"><span class="ico">🍔</span>Food</button>
      <button class="mtab on" data-act="nav" data-to="dineout"><span class="ico">🍽️</span>Dineout</button>
    </div>
    <div class="promo-banner">
      <div class="promo-visual">
        <div class="plate">${imgTag(null, '/img/platter.jpg?v=4', 'Platter')}</div>
        <div class="promo-mid">
          <div class="eyebrow">24% went to town for food last week</div>
          <h2>Weekend <span>Dineout</span></h2>
          <span class="promo-cta">₹0 DELIVERY · GROUP DEALS</span>
        </div>
        <div class="plate">${imgTag(null, '/img/chicken-curry.jpg?v=4', 'Curry')}</div>
      </div>
    </div>
  </section>
  <div class="content">
    <div class="sec-title"><span>Verified Student Rewards Group Tables</span><small>Jadcherla Town · Zero delivery cost</small></div>
    <div class="rest-grid">
    ${deals.map((d, idx) => `<div class="rcard">
      <div class="rthumb">${imgTag(null, idx === 0 ? '/img/chicken-curry.jpg?v=4' : '/img/burger.jpg?v=4', d.name)}<div class="rbadge">DINEOUT<small>STUDENT DEAL</small></div></div>
      <div class="rinfo">
        <div class="rname">${d.name}</div>
        <div class="tcuis">${d.area} · ${d.slot}</div>
        <div style="font-size:12px;font-weight:700;color:var(--green-dark);margin:4px 0 8px">${d.deal}</div>
        <button class="sbtn ${state.bookedDeal === d.id ? 'ghost' : ''}" style="padding:7px 14px;width:auto" data-act="book-deal" data-id="${d.id}">${state.bookedDeal === d.id ? 'Table Reserved ✓' : 'Reserve Table'}</button>
      </div>
    </div>`).join('')}
    </div>
    ${state.bookedDeal ? '<div class="good">Table reserved via Swiggy Dineout! Show your Student Rewards pass at the restaurant.</div>' : ''}
    <div class="sec-title"><span>Popular weekend dishes in Jadcherla Town</span><small>Covered under Student Rewards Dineout</small></div>
    <div class="card" style="padding:12px"><div class="hscroll dish-grid">
      ${allMenuItems(data).filter((m) => m.bestseller).slice(0, 6).map((m) => `<div class="cym-card">
        <div class="cym-img">${imgTag(m.imageUrl, localDishImg(m), m.name)}</div>
        <div class="cym-name"><span class="${m.veg ? 'veg' : 'nv'}" style="width:11px;height:11px"></span><span>${m.name}</span></div>
        <div class="cym-price">${money(m.campusPrice)} <span style="font-size:10.5px;color:var(--green-dark);font-weight:700">20% off</span></div>
      </div>`).join('')}
    </div></div>
  </div>`;
}

function trackingScreen() {
  const slot = activeSlot();
  const ps = livePoolSummary();
  const me = myPoolEntry();
  const confirmed = Boolean(state.pool?.confirmed);
  const arrived = confirmed && state.stage >= 3;
  const collected = confirmed && state.stage >= 4;
  const myBay = me?.bay || state.bay || 'B1';
  const myPin = me?.pin || state.pin || '4821';
  const myBayNum = Number(String(myBay).replace(/\D/g, '')) || 1;
  const count = Math.max(1, ps.committedCount);
  const pct = Math.min(100, (ps.committedTotal / ps.min) * 100);
  const nextStudent =
    state.pool?.participants?.find((p) => p.userId !== state.userId && p.status === 'cart')?.userId ||
    (!state.pool?.participants?.some((p) => p.userId === 'namitha') ? 'namitha'
      : !state.pool?.participants?.some((p) => p.userId === 'rohan') ? 'rohan'
        : !state.pool?.participants?.some((p) => p.userId === 'aastha') ? 'aastha' : null);
  const nextPart = nextStudent ? state.pool?.participants?.find((p) => p.userId === nextStudent) : null;
  const nextName = nextStudent ? USERS[nextStudent].name : null;
  const myPayAmt = me?.foodTotal ?? cartCampusTotal();
  const isUnpaid = !me || me.status === 'cart';

  const participantRows = renderPoolRoster(state.pool?.participants);

  // Pending UPI Hold View (Before Batch Hits ₹1,000 Minimum!)
  if (!confirmed) {
    return `<header class="hdr">
      <div class="loc">
        <button class="back-btn" data-act="nav" data-to="home">←</button>
        <div><div class="loc-title">Campus Drop · ${state.pool?.dropTime ?? slot.arriveBy}</div><div class="loc-sub">UPI Hold Active · ₹0 Debited Yet</div></div>
      </div>
      ${whiteDotsBtn()}
    </header>
    <div class="content" style="padding-bottom:84px">
      <div class="hold-banner">
        <div class="hold-pill">⏳ UPI Payment Hold Active · ₹0 Debited</div>
        <h2 style="margin:0 0 5px;font-size:19px">${currentUser().name}, your ${state.pool?.dropTime ?? slot.arriveBy} drop is live!</h2>
        <p style="margin:0 0 11px;font-size:12.5px;color:#cfd4e2;line-height:1.4"><b>${count} hosteler${count === 1 ? '' : 's'}</b> joined (${money(ps.committedTotal)} of ${money(ps.min)} batch min). Once <b>${money(ps.missing)}</b> more joins before ${state.pool?.orderBy ?? slot.orderBy}, all UPI holds capture automatically.</p>
        <div class="bar"><i style="width:${pct}%"></i></div>
      </div>

      <div class="card">
        <div class="row" style="padding:0;margin-bottom:8px">
          <div class="card-label" style="margin:0">Your Payment</div>
          <span class="ver-tag" style="${isUnpaid ? 'background:#fff4e8;color:var(--orange-deep)' : ''}">${isUnpaid ? 'Not Paid Yet' : 'UPI Hold Authorised ✓'}</span>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;background:#f8f9fb;border:1px solid var(--line);border-radius:12px;margin-bottom:10px">
          <div>
            <div style="font-size:13.5px;font-weight:800;color:var(--ink)">${state.payMethod} · ${money(myPayAmt)}</div>
            <div style="font-size:11.5px;color:var(--mute);margin-top:2px">${isUnpaid ? 'Authorise UPI Hold or pay now to confirm your food' : `Auto-debits when batch hits ${money(ps.min)} (${money(ps.missing)} left)`}</div>
          </div>
          <button class="add-outline" style="padding:5px 10px;font-size:11.5px;flex-shrink:0" data-act="open-payment">Change</button>
        </div>
        <button class="pay-cta" style="width:100%;font-size:13.5px" data-act="pay-now">💳 Pay ${money(myPayAmt)} Now via ${state.payMethod}</button>
        ${nextStudent ? `<button class="btn ghost" style="margin-top:8px" data-act="demo-switch" data-user="${nextStudent}" data-screen="${nextPart ? 'cart' : 'home'}">${nextPart ? `Switch to ${nextName} (${money(nextPart.foodTotal)} in cart) to Pay &amp; Lock Batch →` : `Or Test Flow 1: Open Swiggy as ${nextName} →`}</button>` : ''}
      </div>

      <div class="card">
        <div class="card-label">Share to Lock Faster</div>
        <p style="font-size:12.5px;color:var(--mute);margin:0 0 10px">Drop the Swiggy bulk card into your private NMIMS hostel WhatsApp group—anyone who taps it lands straight on this <b>${state.pool?.dropTime ?? slot.arriveBy}</b> pool.</p>
        <button class="wa-btn" data-act="open-wa">📲 Share Bulk Card to Hostel WhatsApp</button>
      </div>

      <div class="card">
        <div class="card-label">Who Has Ordered for ${state.pool?.dropTime ?? slot.arriveBy} Bulk Drop</div>
        ${participantRows}
      </div>
    </div>`;
  }

  // Confirmed Batch -> Live Heated Gate-Hub Locker View!
  const bayWall = Array.from({ length: 12 }, (_, i) => {
    const n = i + 1;
    const isMine = n === myBayNum;
    const isUsed = n <= count || isMine;
    const cls = isMine && collected ? 'loaded' : arrived && isUsed ? 'loaded' : isUsed ? 'assigned' : '';
    const sub = isMine && collected ? 'Picked ✓' : isMine ? (arrived ? '65°C ★' : 'Your Bay') : (arrived && isUsed ? '65°C ✓' : isUsed ? 'Booked' : 'Open');
    return `<div class="bay-cell ${cls}" style="${isMine ? 'border-color:var(--orange);box-shadow:0 0 0 2px rgba(252,128,25,.28)' : ''}">B${n}<small>${sub}</small></div>`;
  }).join('');

  return `<header class="hdr">
    <div class="loc">
      <button class="back-btn" data-act="nav" data-to="home">←</button>
      <div><div class="loc-title">Order Tracking · ${state.pool?.dropTime ?? slot.arriveBy}</div><div class="loc-sub">Batch Confirmed · UPI Captured ✓</div></div>
    </div>
    ${whiteDotsBtn()}
  </header>
  <div class="content" style="padding-bottom:84px">
    <div class="track-top">
      <h2>${collected ? 'Meal Collected Inside Gate ✓' : arrived ? `Warm in Locker Bay #${myBay}!` : `Batch Locked! ${count} Hostelers Confirmed ✓`}</h2>
      <p>${state.pool?.dropTime ?? slot.arriveBy} Drop · ${money(ps.committedTotal)} batched on 1 rider · All UPI holds captured</p>
    </div>
    <div class="track-grid">
      <div class="locker">
        <div class="bay">Heated Locker Bay #${myBay} · 65°C</div>
        <div class="qr-wrap">${qrSvg(myPin)}</div>
        <div class="pin">${myPin}</div>
        <small style="color:#cfd2dc;display:block;margin-bottom:12px">Rider loads outside Main Gate · You unlock inside<br>Zero rider entry · Warm till <b>${state.pool?.pickupUntil ?? slot.pickupUntil}</b></small>
        ${!collected
          ? `<button class="btn" data-act="unlock">${arrived ? 'Unlock Bay #' + myBay + ' at Main Gate' : 'Fast-Forward & Unlock Bay'}</button>`
          : `<div class="good" style="text-align:center">Bay #${myBay} unlocked! Enjoy your meal.</div>`}
      </div>
      <div style="display:flex;flex-direction:column;gap:14px">
        <div class="card">
          <div class="card-label">Who Ordered in This Batch (NMIMS Campus)</div>
          ${participantRows}
        </div>
        <div class="card">
          <div class="card-label">Live Status</div>
          <ul class="tl">${STAGES.map((s, i) => `<li class="${i <= state.stage ? 'on' : ''}">${s}</li>`).join('')}</ul>
        </div>
        <div class="card">
          <div class="row" style="padding:0;margin-bottom:4px"><div class="card-label" style="margin:0">NMIMS Main Gate Wall · 65°C Thermal Bays</div><span class="ver-tag">${collected ? 'Collected ✓' : arrived ? '65°C Warm' : 'Pre-warming'}</span></div>
          <div class="bay-grid" style="margin-bottom:0">${bayWall}</div>
        </div>
        <button class="wa-btn" data-act="open-wa">📲 Invite More Hostelers (Unlock ₹0 Fee)</button>
        <button class="btn ghost" data-act="reset-all">Start Fresh 0-Student Demo</button>
      </div>
    </div>
  </div>`;
}

function renderAiMsg(m) {
  if (m.who === 'me') return `<div class="msg me">${m.text}</div>`;
  const cards = (m.picks ?? []).map((p) => {
    const qty = qtyOf(p.id);
    return `<div class="ai-dish">
      ${imgTag(p.imageUrl, localDishImg(p), p.name)}
      <div class="ai-dinfo">
        <div class="ai-dname"><span class="${p.veg ? 'veg' : 'nv'}" style="width:11px;height:11px"></span><span>${p.name}</span></div>
        <div class="ai-dsub">${p.restaurantName}</div>
        <div class="ai-dprice">${money(p.campusPrice)}<span>${money(p.appPrice)}</span></div>
      </div>
      ${qty === 0
        ? `<button class="ai-add" data-act="inc" data-id="${p.id}">ADD</button>`
        : `<div class="cstep"><button data-act="dec" data-id="${p.id}">−</button><span>${qty}</span><button data-act="inc" data-id="${p.id}">+</button></div>`}
    </div>`;
  }).join('');
  const allBtn = m.picks?.length > 1
    ? `<button class="ai-all" data-act="add-picks" data-ids="${m.picks.map((p) => `${p.id}:${p.qty ?? 1}`).join(',')}">Add all (${m.picks.reduce((s, p) => s + (p.qty ?? 1), 0)} items · ${money(m.total)}) — Save ${money(m.save)}</button>`
    : '';
  const pairQty = m.pair ? qtyOf(m.pair.id) : 0;
  const pairHtml = m.pair
    ? `<div class="ai-pair"><span>💡 Pairs well: <b>${m.pair.name}</b> (${money(m.pair.campusPrice)}, same rider)</span>${pairQty === 0
      ? `<button data-act="inc" data-id="${m.pair.id}">+ Add</button>`
      : `<div class="cstep"><button data-act="dec" data-id="${m.pair.id}">−</button><span>${pairQty}</span><button data-act="inc" data-id="${m.pair.id}">+</button></div>`}</div>`
    : '';
  return `<div class="msg ai"><div>${m.text}</div>${cards ? `<div class="ai-cards">${cards}</div>` : ''}${allBtn}${pairHtml}</div>`;
}

function sheetOverlay() {
  if (!state.sheet) return '';
  if (state.sheet === 'payment') {
    const slot = activeSlot();
    const ps = livePoolSummary();
    const isGateHub = state.deliveryMode === 'gatehub';
    const c = state.lines.length ? compare(data, state.lines, Math.max(1, ps.students), state.studentOne) : null;
    const activeDelivery = c ? (isGateHub ? c.runFeeShare : (c.swiggyFee + (state.deliveryMode === 'express' ? 24 : 0))) : 0;
    const activeFood = c ? (isGateHub ? c.foodAfterDiscount : c.app) : (myPoolEntry()?.foodTotal ?? 0);
    const gst = c ? activeFood * data.run.otherChargesRate : 0;
    const toPay = activeFood + activeDelivery + gst + state.tip;

    const methods = [
      { id: 'Paytm UPI', sub: 'Preferred · Instant UPI Hold & Auto-Capture', badge: 'RECOMMENDED' },
      { id: 'Google Pay UPI', sub: 'UPI Autopay / Hold supported' },
      { id: 'PhonePe UPI', sub: 'Zero-fee UPI payment' },
      { id: 'Swiggy Money Wallet', sub: 'Available balance: ₹1,250' },
      ...state.savedCards.map((sc) => ({ id: sc.label, sub: `${sc.net} · Saved Card` })),
    ];

    return `<div class="backdrop" data-act="backdrop">
      <div class="sheet">
        <div class="sheet-head">
          <div>
            <h3 style="margin:0">Select Payment Method</h3>
            <div style="font-size:12px;color:var(--mute);margin-top:2px">To Pay <b>${money2(toPay)}</b> · ${isGateHub ? `${slot.arriveBy} Gate-Hub Drop` : 'Direct Delivery'}</div>
          </div>
          <button class="xbtn" data-act="close-sheet">×</button>
        </div>
        <div class="pay-opt-list">
          ${methods.map((m) => `<div class="dtype ${state.payMethod === m.id ? 'on' : ''}" data-act="set-pay" data-id="${m.id}">
            <div class="radio"></div>
            <div style="flex:1;min-width:0">
              <div style="font-size:13.5px;font-weight:800;display:flex;align-items:center;gap:6px">${m.id}${m.badge ? `<span class="ver-tag">${m.badge}</span>` : ''}</div>
              <div style="font-size:11.5px;color:var(--mute);margin-top:1px">${m.sub}</div>
            </div>
          </div>`).join('')}
        </div>
        ${isGateHub && !ps.wouldConfirm ? `
          <button class="pay-cta" style="width:100%;font-size:14px" data-act="pay-hold">⏳ Authorise UPI Hold (${money2(toPay)} · ₹0 debited now)</button>
          <button class="btn ghost" style="padding:11px 14px" data-act="pay-now">💳 Pay ${money2(toPay)} Now &amp; Confirm Immediately</button>
        ` : `
          <button class="pay-cta" style="width:100%;font-size:14px" data-act="pay-now">💳 Pay ${money2(toPay)} via ${state.payMethod}</button>
        `}
      </div>
    </div>`;
  }
  if (state.sheet === 'whatsapp') {
    const slot = activeSlot();
    const ps = livePoolSummary();
    const poolObj = state.pool ?? {
      id: 'NMIMS-' + slot.arriveBy.replace(/[^0-9A-Za-z]/g, ''),
      dropTime: slot.arriveBy,
      orderBy: slot.orderBy,
      pickupUntil: slot.pickupUntil,
      startedBy: currentUser().name,
      minAmount: 1000,
    };
    const deepUrl = buildInviteUrl(location.origin, poolObj, ps);
    const nextUid = !state.pool?.participants?.some((p) => p.userId === 'namitha')
      ? 'namitha'
      : !state.pool?.participants?.some((p) => p.userId === 'rohan')
        ? 'rohan'
        : 'namitha';
    const nextLabel = USERS[nextUid].name;
    return `<div class="backdrop" data-act="backdrop">
      <div class="sheet wa-sheet">
        <div class="wa-hdr">
          <div style="display:flex;align-items:center;gap:10px">
            <div style="width:36px;height:36px;border-radius:50%;background:#128c7e;display:grid;place-items:center;font-size:17px">🏠</div>
            <div>
              <div style="font-size:14.5px;font-weight:800">NMIMS Hostel Unofficial</div>
              <div style="font-size:11px;opacity:.82">Aastha, Namitha, Rohan + 383 others</div>
            </div>
          </div>
          <button class="xbtn" style="background:rgba(255,255,255,.16);color:#fff" data-act="close-sheet">×</button>
        </div>

        <div class="wa-body">
          <div style="align-self:center;font-size:10.5px;background:rgba(255,255,255,.85);color:#54656f;padding:3px 10px;border-radius:99px;font-weight:700">TODAY · PRIVATE HOSTEL GROUP</div>
          <div class="wa-bubble">
            <div style="font-size:11px;font-weight:800;color:#075e54;margin-bottom:5px">${poolObj.startedBy} (You)</div>
            <div class="wa-card" data-act="wa-open-link" data-user="${nextUid}" data-from="${poolObj.startedBy}">
              <div class="wa-card-top">
                <div>
                  <div style="font-size:10px;font-weight:800;opacity:.9;letter-spacing:.5px">SWIGGY CAMPUS GATE-HUB</div>
                  <div style="font-size:15px;font-weight:900;margin-top:2px">${poolObj.dropTime} NMIMS Bulk Drop 🍔</div>
                </div>
                <span style="background:rgba(255,255,255,.2);padding:4px 8px;border-radius:8px;font-size:11px;font-weight:800">Tap to Join</span>
              </div>
              <div class="wa-card-body">
                <div><b>${poolObj.startedBy}</b> started a <b>${poolObj.dropTime}</b> Main Gate drop · <b>${Math.max(1, ps.committedCount)} joined</b> (${money(Math.max(ps.committedTotal, ps.total))} / ${money(ps.min)}).</div>
                <div style="font-size:11.5px;color:var(--mute);margin-top:4px">Pick anything from Four Seasons or Pista House · Pay your own UPI share · Order by ${poolObj.orderBy}</div>
                <span class="wa-link">${deepUrl}</span>
              </div>
            </div>
            <div style="font-size:12px;color:#111b21;margin-top:6px">Guys anyone ordering for ${poolObj.dropTime}? Tap the Swiggy card above to chip in &amp; split delivery! 🔥</div>
            <div style="text-align:right;font-size:10px;color:#667781;margin-top:2px">Just now ✓✓</div>
          </div>
        </div>

        <div class="wa-actions">
          <button class="wa-btn" data-act="wa-open-link" data-user="${nextUid}" data-from="${poolObj.startedBy}">👆 Tap Card → Open in Swiggy as ${nextLabel}</button>
          <button class="btn ghost" style="padding:9px 12px" data-act="copy-deep-link" data-url="${deepUrl}">${state.copied ? 'Deep-Link URL Copied ✓ (Paste in any tab!)' : '🔗 Copy Real Deep-Link URL'}</button>
        </div>
      </div>
    </div>`;
  }
  if (state.sheet !== 'ai') return '';
  const isLive = data?.source === 'live';
  const lastAi = [...state.chat].reverse().find((m) => m.who === 'ai');
  const mcpStatus = lastAi?.mcpSummary || 'get_addresses → search_restaurants → get_restaurant_menu';
  return `<div class="backdrop" data-act="backdrop">
    <div class="sheet">
      <div class="sheet-head"><h3>✨ Swiggy AI · Food MCP</h3><button class="xbtn" data-act="close-sheet">×</button></div>
      <div class="mcp-strip">
        <span class="mcp-pill"><span class="live-dot"></span>${isLive ? 'LIVE MCP' : 'SWIGGY MCP'}</span>
        <span class="mcp-txt">${mcpStatus}</span>
      </div>
      <div class="chat">
        ${state.chat.map(renderAiMsg).join('') || '<div class="msg ai">Connected to <b>mcp.swiggy.com/food</b> (read-only). Ask for any dish, craving, or budget for tonight\'s Gate-Hub drop.</div>'}
      </div>
      <div class="sugg">
        <button data-act="say" data-text="Kadhai paneer and dal makhani">Kadhai paneer + Dal makhani</button>
        <button data-act="say" data-text="Late night snacks under 250">Late-night snacks under ₹250</button>
        <button data-act="say" data-text="Spicy non veg under 300">Spicy non-veg under ₹300</button>
        <button data-act="say" data-text="1 paneer and 1 chicken burger">Paneer + Chicken Burger</button>
      </div>
      <form class="ask" data-act="ask"><input id="ai-q" placeholder="Type cravings or budget..." autocomplete="off"><button>Send</button></form>
      ${cartCount() ? `<button class="btn" data-act="nav" data-to="cart">View Cart (${cartCount()} items · ${money(cartCampusTotal())})</button>` : ''}
    </div>
  </div>`;
}

function bottomNav() {
  if (state.screen === 'cart' && state.lines.length) return '';
  const n = cartCount();
  const floatBar = (state.screen === 'home' || state.screen === 'menu' || state.screen === 'offers') && n > 0
    ? `<button class="cart-float" data-act="nav" data-to="cart"><b>${n} item${n === 1 ? '' : 's'} | ${money(cartCampusTotal())}</b><span>View Cart ${ICONS.bag}</span></button>`
    : '';
  return `${floatBar}<nav class="bnav">
    <button class="${state.screen === 'home' ? 'on' : ''}" data-act="nav" data-to="home">${ICONS.home}<span>Food</span></button>
    <button class="${state.screen === 'menu' ? 'on' : ''}" data-act="nav" data-to="menu">${ICONS.menu}<span>Menu</span></button>
    <button class="${state.screen === 'dineout' ? 'on' : ''}" data-act="nav" data-to="dineout">${ICONS.dine}<span>Dineout</span></button>
    <button class="${state.screen === 'cart' ? 'on' : ''}" data-act="nav" data-to="cart">${ICONS.cart}${n ? `<span class="cnt">${n}</span>` : ''}<span>Cart</span></button>
  </nav>`;
}

function reply(text) {
  state.chat.push({ who: 'me', text });
  const items = allMenuItems(data);
  const { picks, budget, note } = parseRequest(text, items);
  if (!picks.length) {
    const popular = items.filter((m) => m.bestseller).slice(0, 2);
    state.chat.push({
      who: 'ai',
      text: note || "That exact dish isn't on tonight's Gate-Hub menu yet—here are 2 top campus picks instead:",
      picks: popular,
      total: popular.reduce((s, m) => s + m.campusPrice, 0),
      save: popular.reduce((s, m) => s + (m.appPrice - m.campusPrice), 0),
    });
    return;
  }
  const slot = activeSlot();
  const total = picks.reduce((s, m) => s + m.campusPrice * (m.qty ?? 1), 0);
  const save = picks.reduce((s, m) => s + (m.appPrice - m.campusPrice) * (m.qty ?? 1), 0);
  const pickedIds = new Set(picks.map((p) => p.id));
  const pickedRests = new Set(picks.map((p) => p.restaurantId));
  const allVeg = picks.every((p) => p.veg);
  // Suggest a complementary pairing from the other partner restaurant (same rider drop, ₹0 extra delivery).
  const pair = items.find((m) => !pickedIds.has(m.id) && !pickedRests.has(m.restaurantId) && (!allVeg || m.veg) && m.campusPrice <= 150)
    ?? items.find((m) => !pickedIds.has(m.id) && (!allVeg || m.veg) && m.bestseller);
  const restNames = [...new Set(picks.map((p) => p.restaurantName.replace(' Restaurant', '').replace(' Tea & Bakery', '')))].join(' + ');
  const mcpIds = [...pickedRests].map((id) => `#${id}`).join(', ');
  const mcpDetail = `${mcpIds} → ${picks.length} dishes · save ${money(save)}`;
  const mcpSummary = `get_restaurant_menu(${mcpIds}) → ${picks.length} dishes`;
  state.chat.push({
    who: 'ai',
    text: `Great pick from <b>${restNames}</b> for the <b>${slot.arriveBy} Gate-Hub drop</b>${budget ? ` (within ${money(budget)})` : ''}. Tap <b>ADD</b> below—saves <b>${money(save)}</b> with Campus Menu Pricing:`,
    picks,
    total,
    save,
    pair,
    mcpSummary,
  });
  syncToDriver({ mcpEvent: { tool: 'get_restaurant_menu', args: `query="${text}"`, detail: mcpDetail, at: Date.now() } });
}

function splashScreen() {
  if (!state.splash) return '';
  return `<div class="splash" id="splash" data-act="skip-splash">
    <div class="sp-nav">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="#fff"><path d="M21 3L3 10.5l7.2 2.8L13 20.5 21 3z"/></svg>
    </div>
    <div class="sp-title">NMIMS Campus</div>
    <div class="sp-sub">Main Gate · Campus Gate-Hub<br>NMIMS University, Jadcherla, Telangana, India</div>
    <svg class="sp-mark" width="184" height="248" viewBox="0 0 180 240" fill="none">
      <!-- Crisp teardrop pin -->
      <path d="M90 10C43 10 10 45 10 92c0 46 42 92 73 134 3.5 4.8 10.5 4.8 14 0 31-42 73-88 73-134 0-47-33-82-80-82z" fill="#fff"/>
      <!-- Upper right S-cutout -->
      <path d="M172 90c-18 6-46 9-72 9-9 0-14-5-14-14V48c0-4 3.5-7.5 7.5-7.5s7.5 3.5 7.5 7.5v32c0 2.5 2 4.5 4.5 4.5 22 0 48-3 66.5-9.5V90z" fill="#ff5200"/>
      <!-- Lower left S-cutout -->
      <path d="M24 147h58c10 0 17 7 17 17v28c0 4-3.5 7.5-7.5 7.5S84 196 84 192v-24c0-3-2.5-5.5-5.5-5.5H31l-7-15.5z" fill="#ff5200"/>
    </svg>
  </div>`;
}

function syncToDriver(extra = {}) {
  try {
    const cur = JSON.parse(localStorage.getItem(SYNC_KEY) || '{}');
    const next = {
      ...cur,
      slotId: state.slotId,
      lines: state.lines,
      waveIdx: state.waveIdx,
      bay: state.bay,
      pin: state.pin,
      studentOne: state.studentOne,
      screen: state.screen,
      stage: state.stage,
      bookedDeal: state.bookedDeal,
      ...extra,
      updatedAt: Date.now(),
    };
    localStorage.setItem(SYNC_KEY, JSON.stringify(next));
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'gatehub_sync', payload: next }, '*');
    }
  } catch { /* ignore */ }
}

function dotsMenu() {
  if (!state.dotsOpen) return '';
  return `<div class="dot-menu">
    <button data-act="nav" data-to="account">👤 My Account</button>
    <button data-act="acc-jump" data-page="favourites">♡ Favourites</button>
    <button data-act="acc-jump" data-page="help">❓ Help &amp; Support</button>
    <button data-act="open-ai">✨ Swiggy AI Assistant</button>
    ${state.lines.length ? `<button class="danger" data-act="clear-cart">🗑️ Clear Cart (${cartCount()})</button>` : ''}
  </div>`;
}

function accountSubPage(page) {
  const titles = {
    addresses: 'Saved Addresses', payments: 'Payment Modes', refunds: 'My Refunds', wallet: 'Swiggy Money',
    gatehub: 'Campus Gate-Hub', rewards: 'Student Rewards', vouchers: 'My Vouchers', train: 'Order Food on Train',
    favourites: 'Favourites', gifts: 'E-Gift Cards', contact: 'Allow restaurants to contact you', help: 'Help & Support',
  };
  const stdHdr = `<header class="hdr">
    <div class="loc">
      <button class="back-btn" data-act="acc-back">←</button>
      <div><div class="loc-title">${titles[page] ?? 'My Account'}</div></div>
    </div>
    ${whiteDotsBtn()}
  </header>`;

  // 1. SCRATCH & WIN REWARDS (Matches Reference Screenshot 1!)
  if (page === 'vouchers') {
    const cards = [
      { id: 'v1', brand: 'Gate-Hub', icon: '🔒', title: '₹0 Delivery Fee', code: 'GATEHUB0', sub: '10+ hostelers slot' },
      { id: 'v2', brand: 'IXIGO', icon: '✈️', title: 'Up to 30% Off', code: 'SWGG34SFY2', sub: 'Student flights & trains' },
      { id: 'v3', brand: 'Campus Run', icon: '🎉', title: 'Extra 5% Off', code: 'CAMPUS5', sub: '15+ hostelers unlock' },
      { id: 'v4', brand: 'Dineout', icon: '🍽️', title: '20% Off Dining', code: 'DINEOUT20', sub: 'Jadcherla weekend tables' },
      { id: 'v5', brand: 'Swiggy One', icon: '⚡', title: '₹1 for 3 Months', code: 'STUDENTONE', sub: 'Verified campus email' },
      { id: 'v6', brand: 'Swiggy Money', icon: '🎁', title: '₹50 Cashback', code: 'NMIMS50', sub: 'Next Gate-Hub drop' },
    ];
    return `<section class="sw-hero">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <button class="back-btn" style="background:rgba(255,255,255,.14);color:#fff" data-act="acc-back">←</button>
        <span style="font-size:11px;color:#ffd0b0;font-weight:700">Tap any card to scratch!</span>
      </div>
      <div style="font-size:44px;margin-top:4px;animation:floatL 3s ease-in-out infinite">✉️</div>
      <h2>SCRATCH &amp; WIN<br>REWARDS!</h2>
    </section>
    <div class="content" style="padding-bottom:84px">
      <div class="scratch-grid">
        ${cards.map((v) => state.scratched[v.id]
          ? `<div class="scard open" data-act="copy-voucher" data-id="${v.code}">
              <div style="font-size:24px;margin-bottom:4px">${v.icon}</div>
              <div style="font-size:11px;color:var(--mute);font-weight:700">${v.brand}</div>
              <div style="font-size:14px;font-weight:900;margin:3px 0">${v.title}</div>
              <div style="font-size:11px;color:var(--mute)">${v.code}</div>
              <div class="claim">${state.copiedVoucher === v.code ? 'COPIED ✓' : 'CLAIM NOW ›'}</div>
            </div>`
          : `<div class="scard locked" data-act="scratch" data-id="${v.id}">
              <div class="gift-ico">🎁</div>
              <div style="font-size:12px;font-weight:900;letter-spacing:.4px">SCRATCH HERE</div>
            </div>`).join('')}
      </div>
    </div>`;
  }

  // 2. ORDER FOOD ON TRAIN (Matches Reference Screenshot 2!)
  if (page === 'train') {
    return `<section class="train-hero">
      <button class="back-btn" style="background:rgba(255,255,255,.28);color:#fff;margin-bottom:4px" data-act="acc-back">←</button>
      <div class="train-board">
        <div style="font-size:11px;font-weight:800;color:#1b2d45">GET FLAT ₹125 OFF*</div>
        <div style="font-size:22px;font-weight:900;letter-spacing:.3px;color:#102542;margin:2px 0">FOOD ON TRAIN</div>
        <div style="font-size:11.5px;font-weight:700;color:#273b56">Serves at 200+ Stations</div>
      </div>
    </section>
    <div class="content" style="padding-bottom:84px">
      <div class="seg-tabs" style="background:#ebedf2;grid-template-columns:1fr 1fr;margin-bottom:0">
        <button class="seg-tab ${state.trainMode === 'pnr' ? 'on' : ''}" data-act="train-mode" data-id="pnr">🎫 Enter PNR</button>
        <button class="seg-tab ${state.trainMode === 'train' ? 'on' : ''}" data-act="train-mode" data-id="train">🚆 Search by Train</button>
      </div>
      <form class="ask" data-act="pnr-form">
        <input id="pnr-in" placeholder="${state.trainMode === 'pnr' ? 'Enter 10-digit PNR Number' : 'Enter Train Name or Number (e.g. 12723)'}" maxlength="16">
        <button>Check</button>
      </form>
      ${state.pnrMsg ? `<div class="good">${state.pnrMsg}</div>` : ''}
      <div class="card-label" style="margin:6px 2px -6px">Save With Food on Train</div>
      <div class="hscroll">
        <div class="ticket"><b style="font-size:13.5px">Flat ₹140 Off</b><div style="font-size:11.5px;color:var(--mute);margin-top:2px">Above ₹199</div><div style="font-size:10.5px;color:var(--mute);margin-top:6px">At Secunderabad Jn</div></div>
        <div class="ticket"><b style="font-size:13.5px">Items at ₹9</b><div style="font-size:11.5px;color:var(--mute);margin-top:2px">Quick-prep combos</div><div style="font-size:10.5px;color:var(--mute);margin-top:6px">At Jadcherla Jn</div></div>
        <div class="ticket"><b style="font-size:13.5px">Get 60% Off</b><div style="font-size:11.5px;color:var(--mute);margin-top:2px">Up to ₹125</div><div style="font-size:10.5px;color:var(--mute);margin-top:6px">At Hyderabad Decan</div></div>
      </div>
      <div class="note" style="margin-top:8px">Authorised <b>IRCTC</b> catering partner · Same scheduled batch-drop playbook as Campus Gate-Hub</div>
    </div>`;
  }

  // 3. ALLOW RESTAURANTS TO CONTACT YOU (Matches Reference Screenshot 5!)
  if (page === 'contact') {
    const on = state.contactPrefs.shareContact;
    return `<section class="contact-hero">
      <div style="text-align:left"><button class="back-btn" style="background:rgba(255,255,255,.22);color:#fff" data-act="acc-back">←</button></div>
      <svg width="240" height="150" viewBox="0 0 240 150" fill="none" style="margin-top:-6px">
        <g style="animation:floatL 3.2s ease-in-out infinite"><circle cx="52" cy="48" r="22" fill="#fff"/><text x="52" y="55" text-anchor="middle" font-size="18">📞</text></g>
        <g style="animation:floatR 3.8s ease-in-out infinite"><circle cx="192" cy="88" r="24" fill="#fff"/><text x="192" y="96" text-anchor="middle" font-size="20">🏷️</text></g>
        <g style="animation:floatL 4.1s ease-in-out infinite"><circle cx="176" cy="36" r="15" fill="#ffd9c4"/><text x="176" y="42" text-anchor="middle" font-size="13">🏪</text></g>
        <g style="animation:floatR 3.5s ease-in-out infinite"><circle cx="44" cy="100" r="15" fill="#ffd9c4"/><text x="44" y="106" text-anchor="middle" font-size="13">★</text></g>
        <!-- Friendly illustrated student holding phone -->
        <circle cx="120" cy="64" r="28" fill="#e59b71"/>
        <path d="M92 58c4-22 52-24 56 0-12-8-44-8-56 0z" fill="#1b1412"/>
        <circle cx="110" cy="62" r="3.5" fill="#1b1412"/><circle cx="130" cy="62" r="3.5" fill="#1b1412"/>
        <path d="M108 75c5 8 19 8 24 0" stroke="#1b1412" stroke-width="3" stroke-linecap="round"/>
        <path d="M84 148c4-32 18-44 36-44s32 12 36 44H84z" fill="#8e2831"/>
        <rect x="106" y="102" width="28" height="44" rx="5" fill="#1b1e25"/>
      </svg>
    </section>
    <div class="contact-sheet">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding-bottom:14px;border-bottom:1px solid var(--line)">
        <div style="font-size:15px;font-weight:800;line-height:1.35">Share your name "Aastha" and mobile no. "+91 98XXX XXXXX" with the restaurants you order from</div>
        <button class="pill-switch ${on ? 'on' : ''}" data-act="toggle-share-contact" aria-label="Toggle sharing"></button>
      </div>
      <ul style="color:var(--mute);font-size:13px;line-height:1.55;padding-left:18px;margin:14px 0 22px">
        <li>Restaurants may directly send you campus offers and order updates.</li>
        <li>Once shared, your contact details cannot be withdrawn from past orders.</li>
        <li>You can stop sharing these details with new restaurants anytime.</li>
      </ul>
      ${on ? '<div class="good">Enabled — partner restaurants can send you direct Gate-Hub offers.</div>' : ''}
      <div class="note" style="margin-top:18px">By sharing you accept the <u>terms of service</u> &amp; <u>privacy policy</u>.</div>
    </div>`;
  }

  let body = '';
  // 4. FAVOURITES (Matches Reference Screenshot 3 Heart-Egg + Quick Add!)
  if (page === 'favourites') {
    const fRests = data.restaurants.filter((r) => state.favRests.includes(r.id));
    const fDishes = allMenuItems(data).filter((m) => state.favDishes.includes(m.id));
    if (!fRests.length && !fDishes.length) {
      const suggestDishes = allMenuItems(data).filter((m) => m.bestseller).slice(0, 4);
      body = `<div class="fav-egg-stage">
        <div class="egg-bob">
          <svg width="164" height="164" viewBox="0 0 180 180" fill="none">
            <circle cx="90" cy="90" r="78" fill="#a89083"/>
            <circle cx="90" cy="90" r="64" fill="#957c6f"/>
            <path d="M90 132C62 110 42 93 42 72c0-15 11-26 25-26 10 0 18 6 23 14 5-8 13-14 23-14 14 0 25 11 25 26 0 21-20 38-48 60z" fill="#fff"/>
            <circle cx="109" cy="86" r="18" fill="#ffb703"/>
            <circle cx="104" cy="81" r="6" fill="#ffd666"/>
          </svg>
        </div>
        <div style="font-size:15px;font-weight:900;letter-spacing:.4px;color:var(--ink-2);margin-top:4px">WHERE IS THE LOVE?</div>
        <div style="font-size:12.5px;color:var(--mute);margin-top:4px">Once you favorite a restaurant or dish, it will appear here.</div>
      </div>
      <div class="sec-title"><span>Add restaurants to Favourites</span></div>
      ${partnerRests().map((r) => `<div class="rcard">
        <div class="rthumb" style="width:68px;height:68px">${imgTag(r.imageUrl, localRestImg(r), r.name)}</div>
        <div class="rinfo"><div class="rname" style="font-size:14px">${r.name}</div><div class="tcuis">${r.cuisines.join(', ')} · ★ ${r.avgRating}</div></div>
        <button class="sbtn ghost" style="flex:0 0 auto;padding:7px 12px" data-act="fav-rest" data-id="${r.id}">♡ Add</button>
      </div>`).join('')}
      <div class="sec-title"><span>Add popular dishes to Favourites</span></div>
      <div class="card">${suggestDishes.map((m) => `<div class="ai-dish" style="margin-bottom:7px">
        ${imgTag(m.imageUrl, localDishImg(m), m.name)}
        <div class="ai-dinfo"><div class="ai-dname">${m.name}</div><div class="ai-dsub">${m.restaurantName} · ${money(m.campusPrice)}</div></div>
        <button class="sbtn ghost" style="flex:0 0 auto;padding:6px 11px" data-act="fav-dish" data-id="${m.id}">♡ Add</button>
      </div>`).join('')}</div>`;
    } else {
      body = `${fRests.length ? `<div class="sec-title"><span>Favourite Restaurants (${fRests.length})</span></div>
        ${fRests.map((r) => `<div class="rcard" data-act="open-rest" data-id="${r.id}">
          <div class="rthumb" style="width:74px;height:74px">${imgTag(r.imageUrl, localRestImg(r), r.name)}</div>
          <div class="rinfo"><div class="rname" style="font-size:14.5px">${r.name}</div><div class="tcuis">★ ${r.avgRating} · ${r.distanceKm} km</div></div>
          <button class="dish-heart on" style="font-size:20px;padding:6px" data-act="fav-rest" data-id="${r.id}" title="Remove">♥</button>
        </div>`).join('')}` : ''}
      ${fDishes.length ? `<div class="sec-title"><span>Favourite Dishes (${fDishes.length})</span></div>
        <div class="card">${fDishes.map((m) => `<div class="ai-dish" style="margin-bottom:7px">
          ${imgTag(m.imageUrl, localDishImg(m), m.name)}
          <div class="ai-dinfo"><div class="ai-dname">${m.name}</div><div class="ai-dsub">${m.restaurantName}</div><div class="ai-dprice">${money(m.campusPrice)}<span>${money(m.appPrice)}</span></div></div>
          <button class="dish-heart on" style="font-size:18px" data-act="fav-dish" data-id="${m.id}" title="Remove">♥</button>
          ${qtyOf(m.id) === 0
            ? `<button class="ai-add" data-act="inc" data-id="${m.id}">ADD</button>`
            : `<div class="cstep"><button data-act="dec" data-id="${m.id}">−</button><span>${qtyOf(m.id)}</span><button data-act="inc" data-id="${m.id}">+</button></div>`}
        </div>`).join('')}</div>` : ''}`;
    }
  } else if (page === 'payments') {
    // Full Payment Modes: UPI + Saved Cards + Wallets + Corporate & Campus Wallets!
    const radioRow = (label, sub = '') => `<div class="dtype ${state.payMethod === label ? 'on' : ''}" data-act="set-pay" data-id="${label}">
      <div style="display:flex;gap:10px;align-items:center"><span class="radio"></span><div><div class="dname">${label}</div>${sub ? `<div class="dsub">${sub}</div>` : ''}</div></div>
      ${state.payMethod === label ? '<span class="ver-tag">Active</span>' : ''}
    </div>`;
    body = `<div class="card">
      <div class="card-label">UPI</div>
      ${radioRow('Paytm UPI', 'Instant zero-fee UPI')}
      ${radioRow('Google Pay UPI', 'Linked to student bank')}
      ${radioRow('PhonePe UPI', 'Quick 1-tap UPI')}
    </div>
    <div class="card">
      <div class="row" style="padding:0;margin-bottom:6px"><div class="card-label" style="margin:0">Saved Cards</div><button style="border:0;background:transparent;color:var(--orange-deep);font-size:12px;font-weight:800;cursor:pointer" data-act="toggle-add-card">${state.addCardOpen ? 'Close' : '+ Add New Card'}</button></div>
      ${state.savedCards.map((c) => radioRow(c.label, `${c.net} · Tokenised & secured`)).join('')}
      ${state.addCardOpen ? `<form class="ask" style="margin-top:8px" data-act="add-card-form"><input id="card-in" placeholder="Card nickname (e.g. ICICI •••• 3312)" required><button>Save</button></form>` : ''}
    </div>
    <div class="card">
      <div class="card-label">Wallets</div>
      ${radioRow('Swiggy Money (₹200)', 'Student Rewards & DineCash balance')}
      ${radioRow('Amazon Pay Balance', 'Link account for cashback')}
      ${radioRow('Paytm Wallet', 'Fast 1-tap wallet pay')}
    </div>
    <div class="card">
      <div class="card-label">Corporate &amp; Campus Wallets</div>
      ${radioRow('Sodexo / Pluxee Meal Card', 'Tax-free food card · Accepted on Gate-Hub')}
      ${radioRow('NMIMS Campus Dining Wallet', 'Student ID declining balance · Linked ✓')}
    </div>`;
  } else if (page === 'gifts') {
    // E-Gift Cards (Matches Reference Screenshot 4 + Interactive Buy!)
    body = state.giftCards.length
      ? `${state.giftCards.map((g) => `<div class="r-done-card" style="background:linear-gradient(135deg,#ff5200,#c83700);text-align:left">
          <div style="font-size:11px;opacity:.9">SWIGGY CAMPUS E-GIFT CARD</div>
          <div style="font-size:26px;font-weight:900;margin:4px 0">₹${g.amount}</div>
          <div style="font-size:12px;opacity:.92">Code: <b>${g.code}</b> · Valid on Gate-Hub &amp; Dineout</div>
        </div>`).join('')}
        <div class="card"><div class="card-label">Buy Another Gift Card</div><div class="tip-row">${[250, 500, 1000].map((v) => `<button class="tip-pill" data-act="buy-gift" data-val="${v}">+ ₹${v}</button>`).join('')}</div></div>`
      : `<div class="card" style="text-align:center;padding:34px 18px">
          <div class="egg-bob" style="margin-bottom:10px">
            <svg width="140" height="96" viewBox="0 0 160 110" fill="none">
              <ellipse cx="80" cy="88" rx="64" ry="15" fill="#eef3fa"/>
              <rect x="64" y="34" width="66" height="44" rx="18" fill="#e5edf7"/>
              <ellipse cx="64" cy="56" rx="10" ry="22" fill="#d4e0ef"/>
              <ellipse cx="32" cy="74" rx="20" ry="7" fill="#d8e3f2"/>
              <circle cx="52" cy="84" r="3" fill="#4f8ef7"/><circle cx="76" cy="79" r="3" fill="#4f8ef7"/>
            </svg>
          </div>
          <div style="font-size:16px;font-weight:800;margin-bottom:5px">No gift cards purchased yet</div>
          <div style="font-size:12.5px;color:var(--mute);margin-bottom:18px">Your purchased gift cards will be shown here</div>
          <div class="card-label">Send a Hostel Birthday Gift Card</div>
          <div class="tip-row">${[250, 500, 1000].map((v) => `<button class="tip-pill" data-act="buy-gift" data-val="${v}">Buy ₹${v}</button>`).join('')}</div>
        </div>`;
  } else if (page === 'help') {
    // Help & Support (Matches Reference Screenshot 6!)
    const latest = state.pastOrders[0];
    const faqs = [
      { id: 'f1', q: 'Gate-Hub Heated Locker FAQs', a: 'Riders load sealed bags from outside the Main Gate wall; you scan your QR or enter the 4-digit PIN from inside campus anytime till 11:30 PM.' },
      { id: 'f2', q: 'Swiggy One FAQs', a: 'Verified NMIMS students get Swiggy One for ₹1 (3 months), extending ₹0 delivery beyond 7 km exclusively on Campus Gate-Hub slots.' },
      { id: 'f3', q: 'General issues', a: 'For wrong or missing items after 10 PM, tap Past Orders to trigger an instant Swiggy Money refund—no waiting till morning.' },
      { id: 'f4', q: 'Partner Onboarding', a: 'Town restaurants within 15 km of residential campuses can join Gate-Hub at a lean batch tier with zero self-delivery overhead.' },
      { id: 'f5', q: 'Report Safety Emergency', a: '24×7 Swiggy Safety Desk available for students and delivery partners on late-night highway runs.' },
    ];
    body = `<div class="card" style="cursor:pointer" data-act="acc-open" data-page="refunds">
      <div class="row" style="padding:0">
        <div><div style="font-size:15px;font-weight:800">You have 0 active refund</div><div style="font-size:12px;font-weight:800;color:var(--orange-deep);margin-top:4px">VIEW MY REFUNDS ›</div></div>
        <div style="width:42px;height:42px;border-radius:50%;background:#f2f4f8;display:grid;place-items:center;font-size:18px;font-weight:800">₹</div>
      </div>
    </div>
    ${latest ? `<div class="card-label" style="margin:4px 2px -8px">Recent Order</div>
    <div class="card">
      <div class="po-head" style="border-bottom:1px dashed var(--line)">
        <div><div style="font-size:14.5px;font-weight:800">${latest.rest}</div><div style="font-size:12px;color:var(--mute);margin-top:2px">${latest.area}<br>${money(latest.total)}</div></div>
        <span class="po-deliv">Delivered <span class="star" style="width:16px;height:16px;font-size:10px">✓</span></span>
      </div>
      <div style="font-size:12.5px;color:var(--ink-2);padding-top:9px">${latest.summary}<div style="font-size:11.5px;color:var(--mute);margin-top:2px">${latest.date}</div></div>
    </div>` : ''}
    <div class="card" style="cursor:pointer" data-act="acc-back"><div class="row" style="padding:0"><span style="font-weight:700">Issues with Previous Orders</span><span style="color:var(--mute)">›</span></div></div>
    <div class="card-label" style="margin:4px 2px -8px">Help With Other Queries</div>
    <div class="acc-list">
      ${faqs.map((f) => `<div>
        <div class="acc-row" data-act="faq" data-id="${f.id}"><span>${f.q}</span><span style="color:var(--mute)">${state.openFaq === f.id ? '▾' : '›'}</span></div>
        ${state.openFaq === f.id ? `<div class="faq-ans">${f.a}</div>` : ''}
      </div>`).join('')}
    </div>`;
  } else if (page === 'addresses') {
    body = `<div class="card">
      <div class="card-label">Campus Saved Addresses</div>
      <div class="r-stop"><div><div style="font-weight:800;font-size:14px">📍 NMIMS Campus — Main Gate <span class="ver-tag">Default</span></div><div style="font-size:12px;color:var(--mute);margin-top:3px">Swiggy Gate-Hub Thermal Locker, NMIMS University, Jadcherla, Telangana</div></div></div>
      <div class="r-stop"><div><div style="font-weight:800;font-size:14px">🏠 Hostel Block · NMIMS Jadcherla</div><div style="font-size:12px;color:var(--mute);margin-top:3px">Handover at Main Gate (no rider entry inside campus)</div></div></div>
    </div>`;
  } else if (page === 'refunds') {
    body = `<div class="card" style="text-align:center;padding:26px 14px">
      <div style="font-size:30px;margin-bottom:6px">✓</div>
      <div style="font-size:15.5px;font-weight:800">0 active refunds</div>
      <div style="font-size:12.5px;color:var(--mute);margin-top:5px">All Gate-Hub orders include <b>Instant Wrong/Missing Item Refund</b> directly to Swiggy Money—even after 10 PM.</div>
    </div>`;
  } else if (page === 'wallet') {
    body = `<div class="r-done-card" style="background:linear-gradient(135deg,#fc8019,#e85d04)">
      <div style="font-size:11.5px;opacity:.9">SWIGGY MONEY &amp; DINECASH</div>
      <div style="font-size:32px;font-weight:900;margin:4px 0">₹200</div>
      <div style="font-size:12px;opacity:.92">Usable on Campus Gate-Hub drops &amp; Weekend Dineout</div>
    </div>
    <div class="card">
      <div class="card-label">Recent Credits</div>
      <div class="row"><span>Swiggy Student Rewards Bonus</span><b style="color:var(--green-dark)">+₹200</b></div>
      <div class="row mute"><span>Campus Captain Referral Credit</span><span>Earn ₹50/drop</span></div>
    </div>`;
  } else if (page === 'gatehub') {
    body = `<div class="card">
      <div class="card-label">How NMIMS Campus Gate-Hub Works</div>
      <div class="row"><span>1. Order solo (full menu)</span><b>By 6:15 / 7:45 / 9:00 PM</b></div>
      <div class="row"><span>2. 1 rider loads outside wall</span><b>Zero campus entry</b></div>
      <div class="row"><span>3. Scan QR / PIN inside gate</span><b>Warm till 11:30 PM</b></div>
      <div class="row"><span>4. Campus unlock tiers</span><b>10+ = ₹0 fee · 15+ = 5% off</b></div>
      <button class="btn" style="margin-top:12px" data-act="nav" data-to="home">Browse Tonight's Gate-Hub Drop</button>
    </div>`;
  } else if (page === 'rewards') {
    body = `<div class="card">
      <div class="row" style="padding:0;margin-bottom:8px"><b style="font-size:16px">🎓 Swiggy Student Rewards</b><span class="ver-tag">Verified ✓</span></div>
      <div style="font-size:12.5px;color:var(--mute);margin-bottom:12px">College email verified: <b>student@nmims.edu.in</b></div>
      <div class="row"><span>Swiggy One Student (3 months)</span><b>₹1</b></div>
      <div class="row"><span>Gate-Hub free delivery (beyond 7 km)</span><b style="color:var(--green-dark)">${state.studentOne ? 'Active ✓' : 'Included'}</b></div>
      <div class="row"><span>Weekend Dineout town discount</span><b>20% off</b></div>
      <button class="btn" style="margin-top:12px" data-act="toggle-one-btn">${state.studentOne ? 'Swiggy Student One Active ✓' : 'Activate Student One for ₹1'}</button>
    </div>`;
  }

  return `${stdHdr}<div class="content" style="padding-bottom:84px">${body}</div>`;
}

function accountScreen() {
  if (state.accPage) return accountSubPage(state.accPage);
  // Strictly separate orders across Food (solo), Gate-Hub (locker), and Dineout (tables)!
  const orders = state.pastOrders.filter((o) => o.tag === state.pastTab);
  const favTotal = state.favRests.length + state.favDishes.length;

  const starRow = (oid, kind) => {
    const val = state.ratings[`${oid}-${kind}`] ?? 0;
    return `<div class="stars">${[1, 2, 3, 4, 5].map((n) => `<button class="${n <= val ? 'lit' : ''}" data-act="rate" data-key="${oid}-${kind}" data-val="${n}">★</button>`).join('')}</div>`;
  };

  return `<section class="acc-top">
      <div class="acc-bar">
        <div style="display:flex;align-items:center;gap:10px">
          <button class="back-btn" style="background:rgba(255,255,255,.75)" data-act="nav" data-to="home">←</button>
          <span style="font-size:16px;font-weight:800">My Account</span>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          <button class="help-pill" data-act="acc-open" data-page="help">Help</button>
          ${whiteDotsBtn()}
        </div>
      </div>
      <div class="acc-prof">
        <div>
          <div class="acc-name">${currentUser().name}</div>
          <div class="acc-meta">${currentUser().phone}<br>${currentUser().email}</div>
        </div>
        <div class="add-photo">ADD<br>PHOTO</div>
      </div>
    </section>

    <div class="content" style="padding-bottom:84px">
      <div class="card" style="cursor:pointer" data-act="acc-open" data-page="rewards">
        <div class="row" style="padding:0">
          <div>
            <div style="display:flex;align-items:center;gap:7px;margin-bottom:4px">
              <span style="font-size:20px;font-weight:900;color:#e25132;letter-spacing:-.5px">one</span>
              <span style="background:${state.studentOne ? 'var(--green)' : '#c78c18'};color:#fff;font-size:10px;font-weight:800;padding:2px 8px;border-radius:99px">${state.studentOne ? 'STUDENT ACTIVE' : 'RENEW ₹1'}</span>
            </div>
            <div style="font-size:13.5px;font-weight:800">₹420 saved with Gate-Hub &amp; Student One</div>
            <div style="font-size:12px;color:var(--mute);margin-top:2px">${state.studentOne ? '₹0 delivery active beyond 7 km on Campus Gate-Hub' : 'Tap to activate ₹0 Gate-Hub delivery for ₹1 (3 months)'}</div>
          </div>
          <span style="font-size:18px;color:var(--mute)">›</span>
        </div>
      </div>

      <div class="acc-tiles">
        <div class="acc-tile" data-act="acc-open" data-page="addresses"><span>📍</span><span>Saved Address</span></div>
        <div class="acc-tile" data-act="acc-open" data-page="payments"><span>💳</span><span>Payment Modes</span></div>
        <div class="acc-tile" data-act="acc-open" data-page="refunds"><span>↩</span><span>My Refunds</span></div>
        <div class="acc-tile" data-act="acc-open" data-page="wallet"><span>👛</span><span>Swiggy Money</span></div>
      </div>

      <div class="acc-list">
        <div class="acc-row" data-act="acc-open" data-page="gatehub"><span class="acc-row-l"><span>🔒</span><span>Campus Gate-Hub</span><span class="new-tag">NEW</span></span><span style="color:var(--mute)">›</span></div>
        <div class="acc-row" data-act="acc-open" data-page="rewards"><span class="acc-row-l"><span>🎓</span><span>Student Rewards</span><span class="ver-tag">Verified ✓</span></span><span style="color:var(--mute)">›</span></div>
        <div class="acc-row" data-act="acc-open" data-page="vouchers"><span class="acc-row-l"><span>🎟️</span><span>My Vouchers</span><span class="new-tag">SCRATCH</span></span><span style="color:var(--mute)">›</span></div>
        <div class="acc-row" data-act="acc-open" data-page="favourites"><span class="acc-row-l"><span>♡</span><span>Favourites</span>${favTotal ? `<span class="ver-tag">${favTotal}</span>` : ''}</span><span style="color:var(--mute)">›</span></div>
        <div class="acc-row" data-act="acc-open" data-page="gifts"><span class="acc-row-l"><span>🎁</span><span>E-Gift Cards</span></span><span style="color:var(--mute)">›</span></div>
        <div class="acc-row" data-act="acc-open" data-page="contact"><span class="acc-row-l"><span>👨‍🍳</span><span>Allow restaurants to contact you</span></span><span style="color:var(--mute)">›</span></div>
      </div>

      <div class="card-label" style="margin:6px 2px -6px">Past Orders</div>
      <div class="seg-tabs" style="background:#ebedf2;margin-bottom:0">
        <button class="seg-tab ${state.pastTab === 'food' ? 'on' : ''}" data-act="past-tab" data-id="food">Food</button>
        <button class="seg-tab ${state.pastTab === 'gatehub' ? 'on' : ''}" data-act="past-tab" data-id="gatehub">Gate-Hub</button>
        <button class="seg-tab ${state.pastTab === 'dineout' ? 'on' : ''}" data-act="past-tab" data-id="dineout">Dineout</button>
      </div>

      ${orders.map((o) => `<div class="po-card">
        <div class="po-head">
          <div style="display:flex;gap:10px;min-width:0">
            <div class="po-thumb"><img src="${o.img}" alt="${o.rest}"></div>
            <div style="min-width:0">
              <div style="font-size:14px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${o.rest}</div>
              <div style="font-size:11px;color:var(--mute);margin-top:2px">${o.area}</div>
            </div>
          </div>
          <span class="po-deliv">${o.tag === 'dineout' ? 'Completed' : o.tag === 'gatehub' ? 'Locker ✓' : 'Delivered'} <span class="star" style="width:16px;height:16px;font-size:10px">✓</span></span>
        </div>
        <div class="po-items">${o.itemIds.length ? `<span class="po-qty">${o.itemIds.length}×</span>` : '<span class="po-qty">🍽️</span>'}<span>${o.summary}</span></div>
        <div class="po-rate">
          <div><label>${o.tag === 'dineout' ? 'Dining Rating' : 'Food Rating'}</label>${starRow(o.id, 'food')}</div>
          <div><label>${o.tag === 'gatehub' ? 'Locker Experience' : 'Delivery Rating'}</label>${starRow(o.id, 'deliv')}</div>
        </div>
        ${o.tag === 'dineout'
          ? `<button class="reorder-btn" data-act="nav" data-to="dineout">Book Again</button>`
          : `<button class="reorder-btn" data-act="reorder" data-id="${o.id}">Reorder</button>`}
        <div class="po-foot">Ordered: ${o.date} · Bill Total: ${money(o.total)}</div>
      </div>`).join('')}
    </div>`;
}

function updateDemoBar() {
  document.querySelectorAll('#demo-bar .demo-u').forEach((btn) => {
    const uid = btn.dataset.user;
    const p = state.pool?.participants?.find((x) => x.userId === uid);
    btn.classList.toggle('on', uid === state.userId);
    btn.classList.toggle('in', Boolean(p));
    const badge = !p ? '' : p.status === 'cart' ? ' •' : ' ✓';
    btn.textContent = `${USERS[uid].name}${badge}`;
  });
}

function render(preserveFocusId = null) {
  updateDemoBar();
  const body = { home: homeScreen, menu: menuScreen, offers: offersScreen, cart: cartScreen, dineout: dineoutScreen, tracking: trackingScreen, account: accountScreen }[state.screen]();
  root.innerHTML = `${body}${bottomNav()}${dotsMenu()}${sheetOverlay()}${splashScreen()}`;
  const chatEl = root.querySelector('.chat');
  if (chatEl) chatEl.scrollTop = chatEl.scrollHeight;
  if (preserveFocusId) {
    const el = document.getElementById(preserveFocusId);
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  }
}

function startTracking(forceConfirm = false) {
  const slot = activeSlot();
  const u = currentUser();
  const menu = allMenuItems(data);
  const activeLines = state.lines.length ? state.lines : (myPoolEntry()?.lines ?? []);
  const myFoodTotal = linesTotal(activeLines, menu, 'campusPrice');

  if (!state.pool) {
    state.pool = {
      id: 'NMIMS-' + slot.arriveBy.replace(/[^0-9A-Za-z]/g, ''),
      slotId: state.slotId,
      dropTime: slot.arriveBy,
      orderBy: slot.orderBy,
      pickupUntil: slot.pickupUntil,
      startedBy: u.name,
      minAmount: 1000,
      participants: [],
      confirmed: false,
    };
  }

  const existing = state.pool.participants.find((p) => p.userId === u.id);
  const bayNum = existing ? existing.bay : 'B' + (state.pool.participants.length + 1);
  const pinCode = existing ? existing.pin : String(Math.floor(1000 + Math.random() * 9000));
  const entry = {
    userId: u.id,
    name: u.name,
    lines: activeLines.map((l) => ({ ...l })),
    foodTotal: myFoodTotal,
    itemsText: summarizeLines(activeLines),
    bay: bayNum,
    pin: pinCode,
    status: forceConfirm ? 'captured' : 'held',
    payMethod: state.payMethod,
  };
  if (existing) Object.assign(existing, entry);
  else state.pool.participants.push(entry);

  const totalCommitted = state.pool.participants
    .filter((p) => p.status !== 'cart')
    .reduce((s, p) => s + p.foodTotal, 0);
  if (forceConfirm || totalCommitted >= state.pool.minAmount) {
    state.pool.confirmed = true;
    state.pool.participants.forEach((p) => { if (p.status !== 'cart') p.status = 'captured'; });
  }

  state.sheet = null;
  state.bay = bayNum;
  state.pin = pinCode;
  state.carts[u.id] = [...activeLines];
  state.screen = 'tracking';
  state.stage = state.pool.confirmed ? 0 : 0;
  savePool();

  if (state.lines.length) {
    const first = item(state.lines[0].id);
    state.pastOrders.unshift({
      id: 'po-' + Date.now(),
      restId: first?.restaurantId ?? '1234390',
      rest: first?.restaurantName ?? 'Four Seasons Restaurant',
      area: `JADCHERLA · BAY #${bayNum}`,
      img: `/img/rest-${first?.restaurantId ?? '1234390'}.jpg?v=4`,
      itemIds: state.lines.map((l) => l.id),
      summary: state.lines.map((l) => `${l.qty > 1 ? l.qty + '× ' : ''}${item(l.id)?.name ?? ''}`).join(', '),
      date: `Today, ${state.pool.dropTime}`,
      total: myFoodTotal,
      tag: 'gatehub',
    });
  }

  syncToDriver({
    pool: state.pool,
    slotId: state.pool.slotId,
    riderLoaded: false,
    paid: state.pool.confirmed,
    collected: false,
  });

  clearInterval(timer);
  if (state.pool.confirmed) {
    // Simulated kitchen progress stops at "preparing"; the locker only turns warm when the rider app loads it.
    timer = setInterval(() => {
      if (state.stage < 1) { state.stage++; render(); } else clearInterval(timer);
    }, 1800);
  }
}

root.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-act]');
  if (!t || t.tagName === 'FORM' || t.tagName === 'INPUT') {
    if (state.dotsOpen && !e.target.closest('.dot-menu')) { state.dotsOpen = false; render(); }
    return;
  }
  const a = t.dataset.act;
  if (a !== 'toggle-dots') state.dotsOpen = false;
  if (a === 'toggle-dots') { state.dotsOpen = !state.dotsOpen; render(); return; }
  else if (a === 'nav') {
    state.sheet = null; state.copied = false; state.accPage = null; state.search = '';
    if (t.dataset.to === 'menu') state.activeRest = null;
    state.screen = t.dataset.to;
    window.scrollTo(0, 0);
  }
  else if (a === 'menu-back') { state.activeRest = null; state.search = ''; window.scrollTo(0, 0); }
  else if (a === 'acc-jump') { state.screen = 'account'; state.accPage = t.dataset.page; window.scrollTo(0, 0); }
  else if (a === 'clear-cart') { state.lines = []; syncCurrentCartToPool(); syncToDriver(); }
  else if (a === 'acc-open') { state.accPage = t.dataset.page; state.copiedVoucher = null; state.pnrMsg = null; window.scrollTo(0, 0); }
  else if (a === 'acc-back') { state.accPage = null; window.scrollTo(0, 0); }
  else if (a === 'scratch') { state.scratched[t.dataset.id] = true; }
  else if (a === 'train-mode') { state.trainMode = t.dataset.id; state.pnrMsg = null; }
  else if (a === 'toggle-add-card') { state.addCardOpen = !state.addCardOpen; }
  else if (a === 'buy-gift') {
    state.giftCards.unshift({ amount: Number(t.dataset.val), code: 'SWG-' + Math.floor(100000 + Math.random() * 900000) });
  }
  else if (a === 'toggle-share-contact') { state.contactPrefs.shareContact = !state.contactPrefs.shareContact; }
  else if (a === 'faq') { state.openFaq = state.openFaq === t.dataset.id ? null : t.dataset.id; }
  else if (a === 'fav-rest') {
    const id = t.dataset.id;
    state.favRests = state.favRests.includes(id) ? state.favRests.filter((x) => x !== id) : [...state.favRests, id];
  }
  else if (a === 'fav-dish') {
    const id = t.dataset.id;
    state.favDishes = state.favDishes.includes(id) ? state.favDishes.filter((x) => x !== id) : [...state.favDishes, id];
  }
  else if (a === 'set-pay') { state.payMethod = t.dataset.id; }
  else if (a === 'copy-voucher') {
    navigator.clipboard?.writeText(t.dataset.id).catch(() => {});
    state.copiedVoucher = t.dataset.id;
  }
  else if (a === 'open-rest') {
    state.activeRest = t.dataset.id; state.search = ''; state.accPage = null; state.screen = 'menu'; window.scrollTo(0, 0);
    const rr = data.restaurants.find((x) => x.id === t.dataset.id);
    const cnt = (data.menus[t.dataset.id] ?? []).length;
    syncToDriver({ mcpEvent: { tool: 'get_restaurant_menu', args: `restaurantId="${t.dataset.id}"`, detail: `${rr?.name ?? t.dataset.id} → ${cnt} dishes loaded`, at: Date.now() } });
  }
  else if (a === 'subnav') {
    if (t.dataset.id === 'offers') {
      state.screen = 'offers';
      state.offersFilter = 'all';
      window.scrollTo(0, 0);
    } else {
      state.subnav = t.dataset.id;
      if (t.dataset.id === 'all') state.homeSplit = 'explore';
      else if (t.dataset.id === 'gatehub') state.homeSplit = 'drop';
      else if (t.dataset.id === 'latenight') state.slotId = 'latenight';
    }
  }
  else if (a === 'offers-filter') { state.offersFilter = t.dataset.id; }
  else if (a === 'home-split') {
    state.homeSplit = t.dataset.id;
    state.subnav = t.dataset.id === 'drop' ? 'gatehub' : 'all';
  }
  else if (a === 'slot') state.slotId = t.dataset.id;
  else if (a === 'tab') {
    state.activeRest = t.dataset.id; state.search = '';
    const rr = data.restaurants.find((x) => x.id === t.dataset.id);
    const cnt = (data.menus[t.dataset.id] ?? []).length;
    syncToDriver({ mcpEvent: { tool: 'get_restaurant_menu', args: `restaurantId="${t.dataset.id}"`, detail: `${rr?.name ?? t.dataset.id} → ${cnt} dishes`, at: Date.now() } });
  }
  else if (a === 'cym') state.cymTab = t.dataset.id;
  else if (a === 'segtab') state.segTab = t.dataset.id;
  else if (a === 'tip') state.tip = Number(t.dataset.val);
  else if (a === 'dmode') state.deliveryMode = t.dataset.id;
  else if (a === 'toggle-bill') state.billOpen = !state.billOpen;
  else if (a === 'toggle-veg') state.vegOnly = !state.vegOnly;
  else if (a === 'toggle-cutlery') state.cutlery = !state.cutlery;
  else if (a === 'toggle-one-btn') state.studentOne = !state.studentOne;
  else if (a === 'inc') setQty(t.dataset.id, 1);
  else if (a === 'dec') setQty(t.dataset.id, -1);
  else if (a === 'open-ai') state.sheet = 'ai';
  else if (a === 'open-wa') { state.copied = false; state.sheet = 'whatsapp'; }
  else if (a === 'toggle-pool-roster') { state.poolExpanded = !state.poolExpanded; }
  else if (a === 'close-sheet') state.sheet = null;
  else if (a === 'backdrop') { if (e.target === t) state.sheet = null; else return; }
  else if (a === 'skip-splash') { state.splash = false; }
  else if (a === 'join-pool') {
    if (state.pool?.slotId) state.slotId = state.pool.slotId;
    state.activeRest = null;
    state.search = '';
    state.screen = 'menu';
    window.scrollTo(0, 0);
  }
  else if (a === 'demo-switch') {
    switchStudent(t.dataset.user, { viaInviteFrom: null, targetScreen: t.dataset.screen || 'home' });
    return;
  }
  else if (a === 'wa-open-link') {
    // Hero Flow 2: tapping the WhatsApp invite card opens Swiggy directly onto the shared pool as the invited friend!
    if (!state.pool && state.lines.length) {
      startTracking(); // auto-place host's UPI hold if she shared from Cart
    }
    const uid = t.dataset.user || 'namitha';
    const from = t.dataset.from || state.pool?.startedBy || 'Aastha';
    state.homeSplit = 'drop';
    state.subnav = 'gatehub';
    switchStudent(uid, { viaInviteFrom: from, targetScreen: 'home' });
    return;
  }
  else if (a === 'copy-deep-link') {
    navigator.clipboard?.writeText(t.dataset.url || location.href).catch(() => {});
    state.copied = true;
  }
  else if (a === 'say') reply(t.dataset.text);
  else if (a === 'add-picks') {
    for (const pair of (t.dataset.ids || '').split(',')) {
      const [id, q] = pair.split(':');
      if (id && qtyOf(id) === 0) setQty(id, Number(q) || 1);
    }
  }
  else if (a === 'invite') state.waveIdx = Math.min((data.joinWaves?.length ?? 0), state.waveIdx + 1);
  else if (a === 'copy-share') {
    const txt = shareCardText(data, activeSlot(), livePoolSummary());
    navigator.clipboard?.writeText(txt).catch(() => {});
    state.copied = true;
  }
  else if (a === 'book-deal') {
    state.bookedDeal = t.dataset.id;
    const dl = (data.dineoutDeals ?? []).find((d) => d.id === t.dataset.id);
    if (dl && !state.pastOrders.some((o) => o.id === 'do-' + dl.id)) {
      state.pastOrders.unshift({
        id: 'do-' + dl.id, restId: '1234390', rest: dl.name, area: dl.area.toUpperCase(),
        img: dl.id === 'd1' ? '/img/rest-1234390.jpg?v=4' : '/img/rest-1385917.jpg?v=4',
        itemIds: [], summary: dl.deal, date: `Booked · ${dl.slot}`, total: 0, tag: 'dineout',
      });
    }
    syncToDriver({ bookedDeal: t.dataset.id, mcpEvent: { tool: 'dineout_reserve', args: `deal="${dl?.name ?? t.dataset.id}"`, detail: `${dl?.deal ?? 'Table reserved'} (₹0 delivery)`, at: Date.now() } });
  }
  else if (a === 'past-tab') state.pastTab = t.dataset.id;
  else if (a === 'rate') state.ratings[t.dataset.key] = Number(t.dataset.val);
  else if (a === 'reorder') {
    const po = state.pastOrders.find((o) => o.id === t.dataset.id);
    if (po) {
      state.lines = po.itemIds.map((id) => ({ id, qty: 1 }));
      syncCurrentCartToPool();
      state.screen = 'cart';
      syncToDriver();
      window.scrollTo(0, 0);
    }
  }
  else if (a === 'open-payment') { state.sheet = 'payment'; }
  else if (a === 'pay' || a === 'pay-hold') { startTracking(false); window.scrollTo(0, 0); }
  else if (a === 'pay-now') { startTracking(true); window.scrollTo(0, 0); }
  else if (a === 'unlock') { clearInterval(timer); state.stage = 4; syncToDriver({ collected: true, stage: 4 }); }
  else if (a === 'restart' || a === 'reset-all') {
    resetCampusDemo();
    return;
  }
  if (['inc', 'dec', 'add-picks', 'invite', 'slot', 'toggle-one-btn', 'nav'].includes(a)) syncToDriver();
  render();
});

function resetCampusDemo() {
  clearInterval(timer);
  Object.assign(state, {
    userId: 'aastha', carts: { aastha: [], namitha: [], rohan: [] }, pool: null, inviteFrom: null,
    screen: 'home', accPage: null, subnav: 'all', homeSplit: 'explore', slotId: 'early', deliveryMode: 'gatehub',
    segTab: 'type', tip: 0, cymTab: 'popular', billOpen: true, cutlery: false, lines: [], waveIdx: 0,
    activeRest: null, vegOnly: false, search: '', studentOne: false, sheet: null, chat: [],
    stage: 0, pin: null, bay: null, copied: false, bookedDeal: null, splash: false,
  });
  savePool();
  if (location.search) history.replaceState(null, '', location.pathname);
  syncToDriver({ pool: null, riderLoaded: false, paid: false, collected: false, stops: { '1234390': false, '1385917': false } });
  window.scrollTo(0, 0);
  render();
}

document.getElementById('demo-bar')?.addEventListener('click', (e) => {
  const rst = e.target.closest('[data-reset]');
  if (rst) return resetCampusDemo();
  const u = e.target.closest('[data-user]');
  if (u) switchStudent(u.dataset.user, { viaInviteFrom: null, targetScreen: 'home' });
});

root.addEventListener('input', (e) => {
  if (e.target.id === 'home-search' || e.target.id === 'menu-search') {
    state.search = e.target.value;
    if (e.target.id === 'home-search' && state.search.trim()) state.homeSplit = 'explore';
    render(e.target.id);
  }
});

root.addEventListener('change', (e) => {
  if (e.target.dataset.act === 'pref') {
    state.contactPrefs[e.target.dataset.key] = e.target.checked;
  }
});

root.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.dataset.act === 'add-card-form') {
    const label = document.getElementById('card-in')?.value.trim();
    if (label) {
      state.savedCards.push({ id: 'c' + Date.now(), label, net: 'VISA' });
      state.payMethod = label;
      state.addCardOpen = false;
      render();
    }
    return;
  }
  if (e.target.dataset.act === 'pnr-form') {
    const v = document.getElementById('pnr-in')?.value.trim() || '';
    state.pnrMsg = v.length >= 4
      ? `${state.trainMode === 'pnr' ? 'PNR' : 'Train'} ${v}: Pre-booked meal drops available at Secunderabad Jn & Jadcherla stations.`
      : 'Please enter a valid PNR or train number to check stations.';
    render();
    return;
  }
  const input = document.getElementById('ai-q');
  if (!input?.value.trim()) return;
  reply(input.value.trim());
  render('ai-q');
});

function onRealtimePoolUpdate() {
  loadPool();
  if (state.pool?.confirmed && state.screen === 'tracking' && state.stage === 0) {
    clearInterval(timer);
    timer = setInterval(() => {
      if (state.stage < 3) { state.stage++; render(); } else clearInterval(timer);
    }, 1800);
  }
  render();
}

if (rtChannel) {
  rtChannel.onmessage = (ev) => {
    if (ev.data?.type === 'pool') onRealtimePoolUpdate();
  };
}

window.addEventListener('storage', (e) => {
  if (e.key === POOL_KEY) {
    onRealtimePoolUpdate();
    return;
  }
  if (e.key !== SYNC_KEY || !e.newValue) return;
  try {
    const s = JSON.parse(e.newValue);
    if (s.riderLoaded && state.screen === 'tracking' && state.stage < 3) {
      clearInterval(timer);
      state.stage = 3;
      render();
    }
  } catch { /* ignore */ }
});

async function loadAppData() {
  try {
    const r = await fetch('/api/campus-run');
    if (r.ok && (r.headers.get('content-type') || '').includes('json')) return await r.json();
  } catch { /* static host fallback */ }
  return await (await fetch('./data.json')).json();
}

data = await loadAppData();
loadPool();

// Hydrate Hero Flow 2 if opened via a real shared WhatsApp deep-link URL (?pool=...&time=...&from=...)
const invite = parseInviteUrl(location.search);
if (invite) {
  const matchedSlot = (data.slots ?? []).find((s) => s.arriveBy.toLowerCase() === invite.dropTime.toLowerCase()) ?? data.slots[0];
  state.slotId = matchedSlot.id;
  state.inviteFrom = invite.startedBy;
  state.splash = false;
  if (!state.pool || state.pool.id !== invite.id) {
    state.pool = {
      id: invite.id,
      slotId: matchedSlot.id,
      dropTime: matchedSlot.arriveBy,
      orderBy: matchedSlot.orderBy,
      pickupUntil: matchedSlot.pickupUntil,
      startedBy: invite.startedBy,
      minAmount: 1000,
      participants: [{
        userId: 'aastha',
        name: invite.startedBy,
        lines: [{ id: '184898662', qty: 1 }, { id: '184898647', qty: 1 }],
        foodTotal: invite.total || 498,
        bay: 'B1',
        pin: '4821',
        status: (invite.total || 0) >= 1000 ? 'captured' : 'held',
      }],
      confirmed: (invite.total || 0) >= 1000,
    };
    savePool();
  }
  // Open as Namitha (the invited hostel friend) directly on Active Campus Drop!
  state.userId = 'namitha';
  state.homeSplit = 'drop';
  state.subnav = 'gatehub';
}
const qs = new URLSearchParams(location.search);
if (qs.get('clean')) document.body.classList.add('clean');
if (qs.get('nosplash') === '1' || qs.get('resume') || qs.get('preset')) state.splash = false;
// Starting point for the "before" story: the same cart on standard 11 km solo delivery.
if (qs.get('preset') === 'before') {
  state.lines = [{ id: '184898662', qty: 1 }, { id: '184898647', qty: 1 }, { id: '203235771', qty: 1 }];
  state.deliveryMode = 'standard';
  state.slotId = 'latenight';
  state.screen = 'cart';
}
if (qs.get('resume') === 'tracking') {
  try {
    const s = JSON.parse(localStorage.getItem(SYNC_KEY) || '{}');
    if (s.lines?.length) state.lines = s.lines;
    if (typeof s.waveIdx === 'number') state.waveIdx = s.waveIdx;
    if (s.slotId) state.slotId = s.slotId;
    state.bay = s.bay || 'B4';
    state.pin = s.pin || '4821';
    state.stage = s.collected ? 4 : s.riderLoaded ? 3 : 2;
    state.screen = 'tracking';
  } catch { /* ignore */ }
}
render();

// Smoothly dismiss Swiggy launch splash into the landing page after 1.6s.
setTimeout(() => {
  const sp = document.getElementById('splash');
  state.splash = false;
  if (!sp) return;
  sp.classList.add('out');
  setTimeout(() => sp.remove(), 460);
}, 1600);

// Lightweight live countdown + smooth plate cross-fade (updates DOM directly, zero re-render flicker).
setInterval(() => {
  const cd = document.getElementById('hero-cd');
  if (cd && state.screen === 'home') cd.textContent = slotCountdown(activeSlot().orderBy);
}, 1000);

setInterval(() => {
  if (state.screen !== 'home' || state.sheet) return;
  const l = document.getElementById('hero-left-img');
  const r = document.getElementById('hero-right-img');
  if (!l || !r) return;
  heroIdx = (heroIdx + 1) % HERO_SLIDES.length;
  l.classList.add('fade');
  r.classList.add('fade');
  setTimeout(() => {
    l.src = HERO_SLIDES[heroIdx].left;
    r.src = HERO_SLIDES[heroIdx].right;
    l.classList.remove('fade');
    r.classList.remove('fade');
  }, 350);
}, 3500);
