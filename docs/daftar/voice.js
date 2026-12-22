/* دفتر نونو ماركت — understanding a spoken entry.
 * Turns a sentence like "سجّل على أبو أحمد عشرين شيكل خبز" or "محمد دفع خمسين ونص"
 * into { kind, amount, customer candidates, note }. Nothing is saved here: the app always
 * shows what it understood and waits for the user to confirm.
 * Pure functions (no DOM), so they can be tested on their own.
 */
(function (root) {
  'use strict';

  const norm = (s) => String(s || '').trim().toLowerCase()
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[أإآٱا]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[\u064B-\u0652\u0670ـ]/g, '').replace(/[()[\]{}"'«»،,؛;:!?؟\-_/\\]+/g, ' ').replace(/\s+/g, ' ').trim();

  // ---- numbers said as words (Levantine and standard forms) ----
  const W = {};
  const put = (v, ...ws) => ws.forEach((w) => { W[norm(w)] = v; });
  put(1, 'واحد', 'وحده', 'واحده'); put(2, 'اثنين', 'اتنين', 'ثنتين', 'تنتين', 'اثنان');
  put(3, 'ثلاث', 'ثلاثه', 'تلات', 'تلاته', 'تلت'); put(4, 'اربع', 'اربعه'); put(5, 'خمس', 'خمسه');
  put(6, 'سته', 'ستة', 'ست'); put(7, 'سبع', 'سبعه'); put(8, 'ثمان', 'ثماني', 'ثمانيه', 'تمن', 'تمنه', 'تماني', 'تمانيه', 'ثمنه');
  put(9, 'تسع', 'تسعه'); put(10, 'عشر', 'عشره');
  put(11, 'احدعش', 'حداعش', 'احداعش', 'حدعش', 'احدعشر'); put(12, 'اطنعش', 'اتناعش', 'طنعش', 'اثنعش', 'اثناعشر', 'اتنعش');
  put(13, 'تلطعش', 'تلاتطعش', 'ثلاثطعش', 'تلتعش'); put(14, 'اربعطعش', 'اربعتعش'); put(15, 'خمسطعش', 'خمستعش', 'خمسطاش');
  put(16, 'ستطعش', 'سطعش', 'ستعش'); put(17, 'سبعطعش', 'سبعتعش'); put(18, 'تمنطعش', 'ثمنطعش', 'تمنتعش'); put(19, 'تسعطعش', 'تسعتعش');
  put(20, 'عشرين', 'عشرون'); put(30, 'ثلاثين', 'تلاتين', 'ثلاثون'); put(40, 'اربعين', 'اربعون'); put(50, 'خمسين', 'خمسون');
  put(60, 'ستين', 'ستون'); put(70, 'سبعين', 'سبعون'); put(80, 'ثمانين', 'تمانين', 'ثمانون'); put(90, 'تسعين', 'تسعون');
  const HUNDRED = new Set(['ميه', 'مية', 'مايه', 'مئه', 'ماءه', 'ميت', 'مائه'].map(norm));
  put(200, 'ميتين', 'مئتين', 'مئتان');
  [[3, ['تلتميه', 'تلاتميه', 'ثلاثميه', 'ثلثميه', 'ثلاثمئه', 'تلتمية']], [4, ['اربعميه', 'اربعمئه', 'ربعميه']], [5, ['خمسميه', 'خمسمئه']],
    [6, ['ستميه', 'ستمئه']], [7, ['سبعميه', 'سبعمئه']], [8, ['تمنميه', 'ثمانميه', 'تمانميه', 'ثمنمئه', 'ثمانمئه']], [9, ['تسعميه', 'تسعمئه']]]
    .forEach(([n, ws]) => put(n * 100, ...ws));
  const THOUSAND = new Set(['الف', 'الاف', 'تلاف', 'آلاف'].map(norm));
  put(2000, 'الفين', 'الفان');
  const HALF = new Set(['نص', 'نصف', 'ونص', 'ونصف'].map(norm));
  const QUARTER = new Set(['ربع', 'وربع'].map(norm));

  // A word as a number piece: {v} plain value, {mul:100|1000}, {half}, or null.
  function numPiece(tok, allowPrefix) {
    if (/^\d+(\.\d+)?$/.test(tok)) return { v: Number(tok) };
    if (W[tok] != null) return { v: W[tok] };
    if (HUNDRED.has(tok)) return { mul: 100 };
    if (THOUSAND.has(tok)) return { mul: 1000 };
    if (HALF.has(tok)) return { frac: 0.5 };
    if (QUARTER.has(tok)) return { frac: 0.25 };
    // "وعشرين" / "بعشرين" / "ب20"
    if (allowPrefix !== false && tok.length > 1 && 'وب'.includes(tok[0])) return numPiece(tok.slice(1), false);
    return null;
  }

  // Words that carry no name: commands, prepositions, currency, kind words.
  const FILLER = new Set([
    'سجل', 'سجلي', 'سجللي', 'اكتب', 'اكتبلي', 'اكتبي', 'حط', 'حطلي', 'حطي', 'ضيف', 'ضيفلي', 'زيد', 'قيد', 'قيدلي',
    'عليه', 'عليها', 'عليهم', 'لل', 'ل', 'الي', 'لـ', 'من', 'منه', 'منها', 'عند', 'عنده', 'يا', 'لو', 'سمحت', 'بس', 'هلا', 'هلق', 'هلء', 'هسا',
    'اليوم', 'مبلغ', 'قيمه', 'بقيمه', 'حساب', 'حسابه', 'ع', 'في', 'هو', 'هي', 'انو', 'انه', 'كمان', 'تاني', 'ثاني', 'اشي', 'شي', 'اغراض', 'غراض', 'بقيت',
    'دين', 'ديون', 'الدين', 'دينه', 'كدين', 'دفعه', 'الدفعه', 'دفع', 'دفعت', 'دفعلي', 'دافع', 'سدد', 'سددت', 'سددلي', 'تسديد', 'سداد', 'واصل', 'وصل', 'وصلني', 'وصلت',
    'استلمت', 'استلمنا', 'قبضت', 'جاب', 'جابت', 'جابلي', 'رجع', 'رجعت', 'اخد', 'اخدت', 'اخذ', 'اخذت', 'اشتري', 'اشترت', 'سحب', 'سحبت', 'ديّن',
    'شيكل', 'شيقل', 'شواكل', 'شيكلات', 'شيكيل', 'شيكيلات', 'شيكلين', 'شيكل.', 'nis', 'ils', 'شيكل،', 'و', 'ب', 'بـ', 'حق', 'ثمن', 'بحق'
  ].map(norm));
  const PAY = new Set(['دفع', 'دفعت', 'دفعه', 'الدفعه', 'دفعلي', 'دافع', 'سدد', 'سددت', 'سددلي', 'تسديد', 'سداد', 'واصل', 'وصل', 'وصلني', 'وصلت',
    'استلمت', 'استلمنا', 'قبضت', 'جاب', 'جابت', 'جابلي', 'رجع', 'رجعت'].map(norm));
  const DEBT = new Set(['دين', 'الدين', 'ديون', 'دينه', 'كدين', 'عليه', 'عليها', 'اخد', 'اخدت', 'اخذ', 'اخذت', 'اشتري', 'اشترت', 'سحب', 'سحبت',
    'سجل', 'سجلي', 'سجللي', 'حط', 'حطلي', 'حطي', 'اكتب', 'اكتبلي', 'قيد', 'قيدلي', 'زيد', 'ضيف', 'ضيفلي'].map(norm));
  // Words that end the name and start the "what did they take" note.
  const NOTE_START = new Set(['حق', 'ثمن', 'بحق', 'اغراض', 'غراض'].map(norm));

  function lev(a, b) {
    if (a === b) return 0;
    const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, j) => j), cur = new Array(n + 1);
    for (let i = 1; i <= m; i++) {
      cur[0] = i;
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      [prev, cur] = [cur, prev];
    }
    return prev[n];
  }
  const sim = (a, b) => {
    const A = a.replace(/ /g, ''), B = b.replace(/ /g, '');
    if (!A || !B) return 0;
    return Math.max(1 - lev(a, b) / Math.max(a.length, b.length), 1 - lev(A, B) / Math.max(A.length, B.length));
  };

  // How well a run of spoken words matches one customer (0..1).
  function matchScore(words, c) {
    const spoken = words.join(' ');
    // "لابو احمد" / "عابو احمد": a preposition glued to the first word
    const spoken2 = words[0].length > 3 && 'لعب'.includes(words[0][0]) ? [words[0].slice(1)].concat(words.slice(1)).join(' ') : null;
    const forms = [];
    const name = norm(c.name), parts = name.split(' ');
    forms.push([name, 1]);
    if (c.nickname) forms.push([norm(c.nickname), 1], [norm(c.name + ' ' + c.nickname), 1]);
    if (parts.length > 2) forms.push([parts.slice(0, 2).join(' '), 0.93]);
    if (parts.length > 1) {
      // "ابو احمد" is a full way to call someone; a bare first name is weaker
      forms.push([parts[0], parts[0] === 'ابو' || parts[0] === 'ام' ? 0.5 : 0.85]);
      if (parts[0] === 'ابو' || parts[0] === 'ام') forms.push([parts.slice(0, 2).join(' '), 0.95]);
      forms.push([parts[0] + ' ' + parts[parts.length - 1], 0.93]);
    }
    let best = 0;
    for (const [f, w] of forms) {
      best = Math.max(best, sim(spoken, f) * w);
      if (spoken2) best = Math.max(best, sim(spoken2, f) * w * 0.98);
    }
    return best;
  }

  /**
   * parse(text, customers) → {
   *   kind: 'debt'|'payment', kindSure, amount (number|null),
   *   candidates: [{id, score}] best first, nameGuess (string, what was said as a name), note
   * }
   */
  function parse(text, customers) {
    let raw = String(text || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      .replace(/[،,.؟?!:"«»()]+(?!\d)/g, ' ').replace(/(\d),(\d{3})\b/g, '$1$2').replace(/(\d)[٫,](\d)/g, '$1.$2');
    raw = raw.replace(/(\d+(?:\.\d+)?)/g, ' $1 ');
    const rawToks = raw.split(/\s+/).filter(Boolean);
    // token kinds: 'num' | 'fill' | 'word'
    const toks = rawToks.map((r) => {
      const t = norm(r);
      // "على" (alef maqsura) is the preposition; "علي" is a name
      if (r === 'على' || r === 'ع' || r === 'عَلى') return { t, type: 'fill', raw: r };
      return { t, raw: r, type: 'word' };
    });
    let pay = false, debt = false;
    toks.forEach((x) => { if (PAY.has(x.t)) pay = true; if (DEBT.has(x.t)) debt = true; });
    if (rawToks.includes('على')) debt = true;

    // ---- amount: first run of number words ----
    let amount = null, numFrom = -1, numTo = -1;
    for (let i = 0; i < toks.length && amount == null; i++) {
      const p0 = numPiece(toks[i].t);
      if (!p0) continue;
      let total = 0, curv = 0, j = i, any = false;
      for (; j < toks.length; j++) {
        const p = numPiece(toks[j].t);
        if (!p) {
          if (toks[j].t === 'و' && j + 1 < toks.length && numPiece(toks[j + 1].t)) continue;
          if (/^(شيكل|شيقل|شواكل|شيكلات|شيكيل)$/.test(toks[j].t) && j + 1 < toks.length && HALF.has(toks[j + 1].t)) continue;
          break;
        }
        any = true;
        if (p.v != null) {
          curv += p.v;
        } else if (p.mul === 100) curv = (curv || 1) * 100;
        else if (p.mul === 1000) { total += (curv || 1) * 1000; curv = 0; }
        else if (p.frac) curv += p.frac;
      }
      if (any) { amount = Math.round((total + curv) * 100) / 100; numFrom = i; numTo = j; }
    }
    if (amount === 0) amount = null;
    for (let i = numFrom; i >= 0 && i < numTo; i++) toks[i].type = 'num';
    // currency words + "ونص" after a currency word
    toks.forEach((x) => { if (x.type === 'word' && FILLER.has(x.t)) x.type = 'fill'; });
    toks.forEach((x, i) => { if (x.type === 'word' && HALF.has(x.t) && i > 0 && /^(شيكل|شيقل)$/.test(toks[i - 1].t)) x.type = 'num'; });

    // ---- name: the best-matching run of plain words (before any note words) ----
    const words = [];
    toks.forEach((x, i) => { if (x.type === 'word') words.push(i); });
    const scores = new Map();
    const runs = []; // contiguous runs of 1..4 plain words
    for (let a = 0; a < words.length; a++) {
      for (let len = 1; len <= 4 && a + len <= words.length; len++) {
        const idx = words.slice(a, a + len);
        // only contiguous words (no number or note keyword in between)
        let ok = true; for (let k = 1; k < idx.length; k++) if (idx[k] !== idx[k - 1] + 1) ok = false;
        if (ok) runs.push(idx);
      }
    }
    for (const c of customers || []) {
      if (!c || !c.name) continue;
      let best = 0, bestIdx = null;
      for (const idx of runs) {
        const s = matchScore(idx.map((i) => toks[i].t), c);
        if (s > best + 1e-9 || (Math.abs(s - best) < 1e-9 && bestIdx && idx.length > bestIdx.length)) { best = s; bestIdx = idx; }
      }
      // ties (e.g. two "ابو احمد ...") go to the name closest to everything that was said
      if (best >= 0.6) scores.set(c.id, { id: c.id, score: Math.round(best * 1000) / 1000, idx: bestIdx, full: sim(bestIdx.map((i) => toks[i].t).join(' '), norm(c.name)) });
    }
    let candidates = [...scores.values()].sort((a, b) => b.score - a.score || b.idx.length - a.idx.length || b.full - a.full);
    if (candidates.length) { const floor = Math.max(0.6, candidates[0].score - 0.2); candidates = candidates.filter((x) => x.score >= floor).slice(0, 6); }

    // If nobody matched, guess which words were the name: the plain words before the amount / note words.
    let nameIdx = candidates.length ? candidates[0].idx : null;
    if (!nameIdx) {
      nameIdx = [];
      for (const i of words) {
        if (nameIdx.length && i !== nameIdx[nameIdx.length - 1] + 1) break;
        if (numFrom >= 0 && i > numFrom && nameIdx.length) break;
        nameIdx.push(i);
        if (nameIdx.length === 4) break;
      }
    }
    const nameGuess = nameIdx.map((i) => toks[i].raw).join(' ');
    const used = new Set(nameIdx);
    // note: leftover plain words, in the order they were said
    const note = toks.filter((x, i) => x.type === 'word' && !used.has(i)).map((x) => x.raw).join(' ').trim();

    return {
      kind: pay ? 'payment' : 'debt',
      kindSure: pay || debt,
      amount,
      candidates: candidates.map(({ id, score }) => ({ id, score })),
      nameGuess,
      note
    };
  }

  // Of several things the recogniser may have heard, keep the one that makes most sense.
  function best(texts, customers) {
    let top = null, topScore = -1;
    (texts || []).forEach((t, i) => {
      const p = parse(t, customers);
      const s = (p.amount ? 1 : 0) + (p.candidates[0] ? p.candidates[0].score : 0) + (p.kindSure ? 0.2 : 0) - i * 0.05;
      if (s > topScore) { topScore = s; top = Object.assign({ heard: t }, p); }
    });
    return top;
  }

  // Sentences that are not an entry: a question about a balance, or something missing from the shelf.
  // command("قديش على أبو أحمد") → {type:'ask', rest}; command("ناقص حليب وسكر") → {type:'need', items}
  const ASK = new Set(['كم', 'قديش', 'قديه', 'اديش', 'ادي', 'شقد', 'كمان كم'].map(norm));
  const NEED = new Set(['ناقص', 'ناقصنا', 'ناقصني', 'نواقص', 'النواقص', 'بدنا نجيب', 'خلص عنا'].map(norm));
  function command(text) {
    const words = String(text || '').trim().replace(/[؟?.!]+$/g, '').split(/\s+/).filter(Boolean);
    if (words.length < 2) return null;
    const one = norm(words[0]), two = norm(words.slice(0, 2).join(' '));
    if (ASK.has(one)) return { type: 'ask', rest: words.slice(1).filter((w) => !/^(رصيد|حساب|دين|باقي|ضايل|صار)$/.test(norm(w))).join(' ') };
    const cut = NEED.has(two) ? 2 : NEED.has(one) ? 1 : 0;
    if (!cut || words.length <= cut) return null;
    const items = words.slice(cut).join(' ').split(/\s*[،,]\s*|\s+و\s*(?=\S{2,})/).map((x) => x.trim()).filter(Boolean);
    return items.length ? { type: 'need', items } : null;
  }

  root.NonoVoice = { parse, best, norm, command };
})(typeof window !== 'undefined' ? window : globalThis);
