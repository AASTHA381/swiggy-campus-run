// Pure logic, no DOM: easy to test and reused by the UI.

export const money = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
export const money2 = (n) => '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function allMenuItems(data) {
  const out = [];
  for (const [restaurantId, items] of Object.entries(data.menus)) {
    const rest = data.restaurants.find((r) => r.id === restaurantId);
    for (const m of items) out.push({ ...m, restaurantId, restaurantName: rest?.name ?? restaurantId });
  }
  return out;
}

export function linesTotal(lines, menu, key) {
  return lines.reduce((s, l) => {
    const m = menu.find((x) => x.id === l.id);
    return m ? s + m[key] * l.qty : s;
  }, 0);
}

export function runState(data, myLines, extraStudents = []) {
  const menu = allMenuItems(data);
  const others = [...data.seedStudents, ...extraStudents];
  const othersTotal = others.reduce((s, st) => s + linesTotal(st.items.map((id) => ({ id, qty: 1 })), menu, 'campusPrice'), 0);
  const mine = linesTotal(myLines, menu, 'campusPrice');
  const total = othersTotal + mine;
  const students = others.length + (myLines.length ? 1 : 0);
  const freeAt = data.run.freeDeliveryAt ?? 10;
  const discAt = data.run.discountAt ?? 15;
  return {
    total,
    mine,
    students,
    min: data.run.restaurantMinimum,
    confirmed: total >= data.run.restaurantMinimum,
    missing: Math.max(0, data.run.restaurantMinimum - total),
    freeDeliveryUnlocked: students >= freeAt,
    discountUnlocked: students >= discAt,
    toFreeDelivery: Math.max(0, freeAt - students),
    toDiscount: Math.max(0, discAt - students),
  };
}

// What the same cart costs on each route, per person.
export function compare(data, myLines, students, hasStudentOne = false) {
  const menu = allMenuItems(data);
  const app = linesTotal(myLines, menu, 'appPrice');
  const campus = linesTotal(myLines, menu, 'campusPrice');
  const rests = new Set(myLines.map((l) => menu.find((m) => m.id === l.id)?.restaurantId).filter(Boolean));
  const restaurantCount = rests.size;
  // On Swiggy today, ordering from 2 restaurants means 2 separate deliveries.
  const swiggyDeliveries = Math.max(1, restaurantCount);
  const swiggyFee = data.run.runFee * swiggyDeliveries;
  const swiggyToday = app + swiggyFee + app * data.run.otherChargesRate;

  const freeAt = data.run.freeDeliveryAt ?? 10;
  const discAt = data.run.discountAt ?? 15;
  const discRate = data.run.discountRate ?? 0.05;
  const discount = students >= discAt ? campus * discRate : 0;
  const foodAfterDiscount = campus - discount;
  const freeByVolume = students >= freeAt;
  const runFeeShare = (hasStudentOne || freeByVolume) ? 0 : (students > 0 ? data.run.runFee / students : data.run.runFee);
  const campusRun = foodAfterDiscount + runFeeShare;
  return {
    app,
    campus,
    discount,
    foodAfterDiscount,
    swiggyFee,
    swiggyToday,
    runFeeShare,
    freeReason: hasStudentOne ? 'Student One' : freeByVolume ? `${freeAt}+ students` : null,
    campusRun,
    saving: swiggyToday - campusRun,
    vsBulk: campus - campusRun,
    restaurantCount,
  };
}

// Smart query parser & recommender for the Campus Gate-Hub AI assistant.
const TAGS = {
  spicy: /kolhapuri|pepper|egg 65|chatpata|tikka|kathi/i,
  creamy: /makhani|afghani|mughlai|bemisal|cheese|palak/i,
  snack: /burger|roll|fries|pizza|egg 65/i,
  dinner: /paneer|dal|chicken|murgh/i,
  protein: /chicken|murgh|egg|paneer|palak/i,
  cheap: /fries|burger|roll|dal/i,
};

const STOP = new Set([
  'i','want','need','give','me','add','get','order','please','plz','some','a','an','the','and','with','or','for',
  'of','to','from','in','on','at','under','below','max','within','less','than','rs','inr','rupees','food','dish',
  'dishes','item','items','something','good','best','popular','bestseller','recommend','suggest','tonight','eat',
  'veg','vegetarian','non','nonveg','spicy','creamy','mild','rich','snack','snacks','dinner','meal','combo',
  'cheap','budget','light','quick','late','night','protein','healthy','pista','house','four','seasons','only',
]);

function norm(s) {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function parseRequest(text, menu) {
  let t = norm(text);
  const budgetMatch = t.match(/(?:under|below|max|within|budget|less than)\s*(\d+)/) || t.match(/(\d+)\s*(?:rs|inr|rupees|budget)/);
  const budget = budgetMatch ? Number(budgetMatch[1]) : null;
  if (budgetMatch) t = t.replace(budgetMatch[0], ' ');

  const wantNonVeg = /\bnon\s*veg\b/.test(t);
  const wantVeg = !wantNonVeg && /\bveg(?:etarian)?\b/.test(t);
  const wantPista = /\bpista\b/.test(t);
  const wantFour = /\bfour\s*seasons?\b/.test(t);

  let pool = [...menu];
  if (wantVeg) pool = pool.filter((m) => m.veg);
  if (wantNonVeg) pool = pool.filter((m) => !m.veg);
  if (wantPista && !wantFour) pool = pool.filter((m) => /pista/i.test(m.restaurantName ?? ''));
  if (wantFour && !wantPista) pool = pool.filter((m) => /four seasons/i.test(m.restaurantName ?? ''));

  const picks = [];
  const used = new Set();
  const addPick = (m, qty = 1) => {
    if (!m || used.has(m.id)) return;
    used.add(m.id);
    picks.push({ ...m, qty });
  };

  // 1. Exact & multi-word dish name matching first (longest names first so "paneer cheese burger" beats "burger").
  const byNameLen = [...pool].sort((a, b) => norm(b.name).length - norm(a.name).length);
  for (const m of byNameLen) {
    const clean = norm(m.name).replace(/\b7 inch\b/g, '').trim();
    const re = new RegExp(`(?:(\\d+)\\s*(?:x\\s*)?)?\\b${clean.replace(/\s+/g, '\\s+')}s?\\b`);
    const hit = t.match(re);
    if (hit && (!budget || m.campusPrice <= budget)) {
      t = t.replace(hit[0], ' ');
      addPick(m, Math.min(parseInt(hit[1] || '1', 10) || 1, 4));
    }
  }

  // 2. Distinctive dish-word matching (e.g. "kadhai", "palak", "makhani", "kolhapuri", "musallam", "khurchan", "kathi").
  const words = t.split(' ').filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));
  const specificScores = pool
    .filter((m) => !used.has(m.id) && (!budget || m.campusPrice <= budget))
    .map((m) => {
      const mWords = norm(m.name).split(' ');
      const hits = words.filter((w) => mWords.some((mw) => mw === w || (w.length >= 4 && mw.startsWith(w)) || (mw.length >= 4 && w.startsWith(mw))));
      // Weight rare/specific words higher than generic category words
      const score = hits.reduce((s, w) => s + (['paneer','chicken','murgh','dal','burger','pizza','roll','cheese'].includes(w) ? 1 : 3), 0);
      return { m, score, hits };
    })
    .filter((x) => x.score >= 3)
    .sort((a, b) => b.score - a.score || (b.m.bestseller ? 1 : 0) - (a.m.bestseller ? 1 : 0));

  for (const { m, hits } of specificScores) {
    // Only add if at least one distinctive hit word is still unclaimed in t
    const unclaimed = hits.some((w) => new RegExp(`\\b${w}`).test(t));
    if (!unclaimed) continue;
    hits.forEach((w) => { t = t.replace(new RegExp(`\\b${w}\\w*\\b`), ' '); });
    addPick(m, 1);
  }

  // 3. Generic category requests with quantity & qualifiers (e.g. "1 paneer and 1 chicken burger", "2 rolls").
  const groups = [
    ['burger', (m) => /burger/i.test(m.name)],
    ['pizza', (m) => /pizza/i.test(m.name)],
    ['roll', (m) => /roll/i.test(m.name)],
    ['fries', (m) => /fries/i.test(m.name)],
    ['paneer', (m) => /paneer/i.test(m.name) && !/burger|roll|pizza/i.test(m.name)],
    ['dal', (m) => /dal/i.test(m.name)],
    ['chicken', (m) => /chicken|murgh/i.test(m.name) && !/burger|roll|pizza/i.test(m.name)],
    ['egg', (m) => /egg/i.test(m.name)],
  ];
  for (const [word, test] of groups) {
    const re = new RegExp(`(?:(\\d+)\\s*(?:x\\s*)?)?(?:(veg|chicken|paneer|cheese|spicy|creamy)\\s+)?\\b${word}s?\\b`);
    const hit = t.match(re);
    if (!hit) continue;
    t = t.replace(hit[0], ' ');
    const qty = Math.min(parseInt(hit[1] || '1', 10) || 1, 4);
    const qual = hit[2];
    let cand = pool.filter((m) => test(m) && !used.has(m.id));
    if (qual) {
      const qCand = cand.filter((m) => (
        qual === 'veg' ? m.veg
          : qual === 'spicy' ? TAGS.spicy.test(m.name)
            : qual === 'creamy' ? TAGS.creamy.test(m.name)
              : new RegExp(qual, 'i').test(m.name)
      ));
      if (qCand.length) cand = qCand;
    }
    if (budget) cand = cand.filter((m) => m.campusPrice <= budget);
    cand.sort((a, b) => (b.bestseller ? 1 : 0) - (a.bestseller ? 1 : 0) || a.campusPrice - b.campusPrice);
    cand.slice(0, qty).forEach((m) => addPick(m, 1));
  }

  // 4. Intent / mood / budget recommendations when user asks broadly ("spicy food under 300", "late night snacks", "best dinner combo").
  if (!picks.length) {
    const raw = norm(text);
    const hasIntent = /\b(spicy|creamy|mild|rich|snack|snacks|fast|light|quick|late|night|dinner|meal|combo|cheap|budget|protein|healthy|best|popular|recommend|suggest|hungry|veg|non\s*veg|pista|four\s*seasons)\b/.test(raw) || budget !== null;
    if (hasIntent) {
      let cand = [...pool];
      if (/\bspicy|hot|masala\b/.test(raw)) cand = cand.filter((m) => TAGS.spicy.test(m.name));
      else if (/\bcreamy|mild|rich|malai\b/.test(raw)) cand = cand.filter((m) => TAGS.creamy.test(m.name));
      else if (/\bsnack|snacks|fast|light|quick|late|night\b/.test(raw)) cand = cand.filter((m) => TAGS.snack.test(m.name));
      else if (/\bprotein|gym|healthy\b/.test(raw)) cand = cand.filter((m) => TAGS.protein.test(m.name));
      else if (/\bdinner|curry|gravy\b/.test(raw)) cand = cand.filter((m) => TAGS.dinner.test(m.name));
      if (!cand.length) cand = [...pool];

      cand.sort((a, b) => (b.bestseller ? 1 : 0) - (a.bestseller ? 1 : 0) || a.campusPrice - b.campusPrice);
      const wantCombo = /\b(combo|meal|dinner|for 2|two|friends|snacks)\b/.test(raw) || (budget && budget >= 250);
      if (budget) {
        let rem = budget;
        const limit = wantCombo ? 2 : 1;
        for (const m of cand) {
          if (picks.length >= limit) break;
          if (m.campusPrice <= rem) { addPick(m, 1); rem -= m.campusPrice; }
        }
        // If total budget couldn't fit 2, try cheapest single dish under budget
        if (!picks.length) {
          const cheapest = [...pool].filter((m) => m.campusPrice <= budget).sort((a, b) => a.campusPrice - b.campusPrice)[0];
          if (cheapest) addPick(cheapest, 1);
        }
      } else {
        cand.slice(0, wantCombo ? 2 : 1).forEach((m) => addPick(m, 1));
      }
    }
  }

  // Helpful note if nothing matched (e.g. user asked for "biryani" or "momos" not on partner menu yet)
  let note = null;
  if (!picks.length) {
    const suggestions = [...pool].filter((m) => m.bestseller).slice(0, 3).map((m) => `${m.name} (${money(m.campusPrice)})`);
    note = budget
      ? `No matching dish fits under ${money(budget)}. Lowest on tonight's menu starts at ${money(Math.min(...pool.map((m) => m.campusPrice)))}.`
      : `That exact item isn't on tonight's Gate-Hub partner menu yet. Popular picks right now: ${suggestions.join(', ')}.`;
  }
  return { picks, budget, note };
}

// 1-tap WhatsApp share card (zero bot in group; students/Campus Captains drop it voluntarily).
export function shareCardText(data, slot, rs) {
  const goal = !rs.freeDeliveryUnlocked
    ? `${rs.toFreeDelivery} more student${rs.toFreeDelivery === 1 ? '' : 's'} to unlock ₹0 delivery fee`
    : !rs.discountUnlocked
      ? `${rs.toDiscount} more to unlock 5% off`
      : '₹0 delivery + 5% off unlocked';
  return `Swiggy Gate-Hub · ${slot.label} (${data.run.campus}): ${rs.students} hostelers joined (${goal}). Order solo from the full menu by ${slot.orderBy} — heated locker pickup inside gate till ${slot.pickupUntil}.`;
}

// Multi-student Campus Pool summary (starts at 0; tracks live cart additions + UPI holds in real time).
export function poolSummary(data, pool, myLines = [], currentUserId = null) {
  const menu = allMenuItems(data);
  const min = pool?.minAmount ?? 1000;
  const participants = pool?.participants ?? [];
  const totalOf = (p) => (p.foodTotal ?? linesTotal(p.lines ?? [], menu, 'campusPrice'));
  const committed = participants.filter((p) => p.status !== 'cart');
  const committedTotal = committed.reduce((s, p) => s + totalOf(p), 0);
  const activeTotal = participants.reduce((s, p) => s + totalOf(p), 0);
  const alreadyIn = currentUserId ? participants.some((p) => p.userId === currentUserId) : false;
  const draftMine = alreadyIn ? 0 : linesTotal(myLines, menu, 'campusPrice');
  const total = activeTotal + draftMine;
  const committedCount = committed.length;
  const activeCount = participants.length;
  const students = activeCount + (draftMine > 0 ? 1 : 0);
  const freeAt = data.run.freeDeliveryAt ?? 10;
  const discAt = data.run.discountAt ?? 15;
  return {
    committedCount,
    committedTotal,
    activeCount,
    activeTotal,
    draftMine,
    students,
    total,
    min,
    confirmed: committedTotal >= min,
    wouldConfirm: total >= min,
    missing: Math.max(0, min - committedTotal),
    missingWithDraft: Math.max(0, min - total),
    freeDeliveryUnlocked: students >= freeAt,
    discountUnlocked: students >= discAt,
    toFreeDelivery: Math.max(0, freeAt - students),
    toDiscount: Math.max(0, discAt - students),
  };
}

// Build a portable deep-link URL for private WhatsApp group sharing (works even in incognito/other devices).
export function buildInviteUrl(origin, pool, summary) {
  const params = new URLSearchParams({
    pool: pool.id,
    time: pool.dropTime,
    from: pool.startedBy,
    count: String(Math.max(1, summary.committedCount)),
    total: String(Math.round(summary.committedTotal)),
  });
  return `${origin}/?${params.toString()}`;
}

export function parseInviteUrl(search) {
  const p = new URLSearchParams(search || '');
  const poolId = p.get('pool');
  if (!poolId) return null;
  return {
    id: poolId,
    dropTime: p.get('time') || '6:40 PM',
    startedBy: p.get('from') || 'Aastha',
    count: Math.max(1, Number(p.get('count') || '1') || 1),
    total: Math.max(0, Number(p.get('total') || '0') || 0),
  };
}
