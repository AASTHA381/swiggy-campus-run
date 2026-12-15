import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { allMenuItems, runState, compare, parseRequest, shareCardText, poolSummary, buildInviteUrl, parseInviteUrl } from './public/logic.js';
import { parseMenuText } from './mcp.js';
import { mergeLive } from './server.js';

const data = JSON.parse(await readFile(new URL('./data/mcp-snapshot.json', import.meta.url)));
const menu = allMenuItems(data);

test('seed students span two restaurants and are below ₹2,000 minimum', () => {
  const rs = runState(data, []);
  assert.equal(rs.students, 6);
  assert.equal(rs.total, 1695);
  assert.equal(rs.confirmed, false);
  assert.equal(rs.freeDeliveryUnlocked, false);
});

test('run confirms and unlocks ₹0 fee at 10+ and 5% off at 15+ students', () => {
  const mine = [{ id: '184898662', qty: 1 }, { id: '203235773', qty: 1 }]; // Four Seasons + Pista House
  const wave1 = data.joinWaves[0];
  const wave2 = [...data.joinWaves[0], ...data.joinWaves[1]];

  const r1 = runState(data, mine, wave1);
  assert.equal(r1.students, 11);
  assert.equal(r1.confirmed, true);
  assert.equal(r1.freeDeliveryUnlocked, true);
  assert.equal(r1.discountUnlocked, false);

  const r2 = runState(data, mine, wave2);
  assert.equal(r2.students, 16);
  assert.equal(r2.discountUnlocked, true);
});

test('Student One and volume tiers make Campus Run equal or cheaper than Phone Bulk', () => {
  const mine = [{ id: '184898660', qty: 1 }, { id: '203235773', qty: 1 }]; // 299 + 120 = 419 across 2 restaurants
  const withOne = compare(data, mine, 7, true);
  assert.equal(withOne.runFeeShare, 0);
  assert.equal(withOne.campusRun, 419); // equals Phone Bulk
  assert.equal(withOne.restaurantCount, 2);

  const at15 = compare(data, mine, 15, false);
  assert.equal(at15.runFeeShare, 0);
  assert.ok(at15.discount > 0);
  assert.ok(at15.campusRun < at15.campus); // strictly cheaper than Phone Bulk
  assert.ok(at15.vsBulk > 0);
});

test('assistant mixes items across both restaurants', () => {
  const { picks } = parseRequest('1 paneer and 1 chicken burger', menu);
  assert.equal(picks.length, 2);
  const rests = new Set(picks.map((p) => p.restaurantId));
  assert.equal(rests.size, 2);
});

test('assistant matches exact dish names, flavors, budgets, and out-of-menu queries', () => {
  const exact = parseRequest('2 kadhai paneer and dal makhani', menu).picks;
  assert.deepEqual(exact.map((p) => [p.name, p.qty]), [['Kadhai paneer', 2], ['Dal makhani', 1]]);

  const snacks = parseRequest('late night snacks under 250', menu).picks;
  assert.ok(snacks.length >= 2);
  assert.ok(snacks.reduce((s, p) => s + p.campusPrice, 0) <= 250);

  const spicy = parseRequest('spicy non veg under 300', menu).picks;
  assert.ok(spicy.length >= 1 && spicy.every((p) => !p.veg && p.campusPrice <= 300));

  const missing = parseRequest('momos', menu);
  assert.equal(missing.picks.length, 0);
  assert.match(missing.note, /isn't on tonight's/i);
});

test('parses Swiggy menu text, skips images and add-on flags', () => {
  const text = `## Veg Main Course
  - Dal tadka - ₹239 | Veg  (ID: 184898646)
  - Kadhai paneer - ₹399 | Veg [image: https://x/y.jpg] (ID: 184898662)
  - Egg 65 - ₹329 | Non-veg  (ID: 184898723)
  - Chicken fried mandi [4 pieces] - ₹1149 | Non-veg, has addons (ID: 184428551)`;
  const items = parseMenuText(text);
  assert.equal(items.length, 4);
  assert.deepEqual(items[0], { id: '184898646', name: 'Dal tadka', appPrice: 239, veg: true });
  assert.equal(items[2].veg, false);
});

test('mergeLive keeps Four Seasons matched dishes and preserves Pista House', () => {
  const live = { addressLabel: 'x', partnerId: '1234390', restaurants: [], menu: [
    { id: '184898646', name: 'Dal tadka', appPrice: 250, veg: true },
    { id: '1', name: 'Veg biryani', appPrice: 329, veg: true } ] };
  const d = mergeLive(data, { prices: { 'dal tadka': 179 } }, live);
  assert.equal(d.menus['1234390'].length, 1);
  assert.equal(d.menus['1234390'][0].campusPrice, 179);
  assert.equal(d.menus['1234390'][0].appPrice, 250);
  assert.equal(d.menus['1385917'].length, 8);
});

test('shareCardText reflects next unlock tier and pickup time', () => {
  const slot = data.slots.find((s) => s.id === 'latenight');
  const rs = runState(data, [{ id: '184898660', qty: 1 }]);
  const msg = shareCardText(data, slot, rs);
  assert.match(msg, /10:15 PM Late-Night Locker/);
  assert.match(msg, /3 more students to unlock ₹0 delivery fee/);
  assert.match(msg, /11:30 PM/);
});

test('multi-student campus pool starts at 0 and confirms on 3rd student', () => {
  const empty = poolSummary(data, null, [], 'aastha');
  assert.equal(empty.committedCount, 0);
  assert.equal(empty.confirmed, false);

  const pool = {
    id: 'NMIMS-640PM', dropTime: '6:40 PM', startedBy: 'Aastha', minAmount: 1000,
    participants: [
      { userId: 'aastha', name: 'Aastha', foodTotal: 498 },
      { userId: 'namitha', name: 'Namitha', foodTotal: 299 },
    ],
  };
  const before3rd = poolSummary(data, pool, [{ id: '184898668', qty: 1 }], 'rohan');
  assert.equal(before3rd.committedCount, 2);
  assert.equal(before3rd.confirmed, false);
  assert.equal(before3rd.wouldConfirm, true);
  assert.equal(before3rd.total, 498 + 299 + 299);

  // Real-time cart additions (status: 'cart') are visible in activeCount & activeTotal immediately
  const liveDraft = poolSummary(data, {
    ...pool,
    participants: [{ userId: 'aastha', name: 'Aastha', foodTotal: 498, status: 'cart' }],
  }, [], 'namitha');
  assert.equal(liveDraft.activeCount, 1);
  assert.equal(liveDraft.activeTotal, 498);
  assert.equal(liveDraft.committedCount, 0);
});

test('WhatsApp invite URL round-trips pool metadata cleanly', () => {
  const pool = { id: 'NMIMS-640PM', dropTime: '6:40 PM', startedBy: 'Aastha', minAmount: 1000 };
  const url = buildInviteUrl('https://swiggy-campus-run.vercel.app', pool, { committedCount: 1, committedTotal: 498 });
  const parsed = parseInviteUrl(new URL(url).search);
  assert.deepEqual(parsed, { id: 'NMIMS-640PM', dropTime: '6:40 PM', startedBy: 'Aastha', count: 1, total: 498 });
});
