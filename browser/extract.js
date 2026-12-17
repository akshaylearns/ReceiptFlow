// Apply the exported scikit-learn TF-IDF transform and logistic regression.
export function predict(text, model) {
  const tokens = text.toLowerCase().match(/[\p{L}\p{N}_]{2,}/gu) || [];
  const features = [...tokens, ...tokens.slice(1).map((word, i) => tokens[i] + ' ' + word)];
  const counts = new Map();
  for (const term of features) {
    if (!Object.hasOwn(model.vocab, term)) continue;
    const i = model.vocab[term];
    counts.set(i, (counts.get(i) || 0) + 1);
  }
  const values = [...counts].map(([i, n]) => [i, (1 + Math.log(n)) * model.idf[i]]);
  const norm = Math.hypot(...values.map(([, v]) => v)) || 1;
  const scores = model.weights.map((weights, k) =>
    Math.exp(model.bias[k] + values.reduce((sum, [j, v]) => sum + (v * weights[j]) / norm, 0)),
  );
  const best = Math.max(...scores);
  return best / scores.reduce((a, b) => a + b, 0) >= 0.24
    ? model.classes[scores.indexOf(best)]
    : 'Other';
}

function parseDate(line) {
  const m =
    line.match(/\b(\d{1,4})[- /.,]+([a-z]{3,9}|\d{1,2})[- /.,]+(\d{2,4})\b/i) ||
    line.match(/\b(\d{1,2})([a-z]{3,9})(\d{4})\b/i);
  const usa = line.match(/\b([a-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\b/i);
  if (!m && !usa) return null;
  let [d, mo, y] = m ? m.slice(1) : [usa[2], usa[1], usa[3]];
  if (d.length === 4) [y, d] = [d, y];
  if (isNaN(mo))
    mo =
      'jan feb mar apr may jun jul aug sep oct nov dec'
        .split(' ')
        .indexOf(mo.toLowerCase().slice(0, 3)) + 1;
  if (+mo > 12 && +d <= 12) [mo, d] = [d, mo];
  if (y.length === 2) y = (+y < 69 ? '20' : '19') + y;
  const stamp = [y, String(mo).padStart(2, '0'), String(d).padStart(2, '0')].join('-');
  const date = new Date(stamp + 'T12:00:00Z');
  return !isNaN(date) && date.toISOString().slice(0, 10) === stamp ? stamp : null;
}

export function extract(text, model) {
  const ref =
    /\b(?:purchase\s*order|invoice|receipt|bill|order|po|inv)\s*(?:(?:no\.?|number|id|ref)\s*[:#-]?|[:#])\s*([a-z0-9][\w/.-]{0,79})/i;
  const currency =
    text.toUpperCase().match(/\b(INR|USD|GBP|EUR|CAD|AUD|AED|SGD)\b/)?.[1] ||
    (text.includes('€') ? 'EUR' : text.includes('£') ? 'GBP' : text.includes('$') ? 'USD' : 'INR');
  const f = {
    vendor:
      text
        .match(/^(?:vendor|supplier|from|merchant|seller)\s*:\s*(.+)$/im)?.[1]
        ?.trim()
        .slice(0, 150) || '',
    number: text.match(ref)?.[1] || '',
    kind: /purchase\s*order|\bPO\s*(?:#|no\b)/i.test(text)
      ? 'Purchase order'
      : /invoice/i.test(text)
        ? 'Invoice'
        : 'Receipt',
    currency,
    date_issued: null,
    items: [],
    subtotal: null,
    tax: '0',
    discount: '0',
    total: null,
  };
  let summary = false,
    taxTotal;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/\s+/g, ' ');
    // Scanned dividers can turn into a few letters followed by a long rule.
    if (!line || /^[a-z]{0,3}\s*[-—–_=]{2,}$/i.test(line)) continue;
    const date = parseDate(line);
    if (date && !/^(?:due|payment due)/i.test(line)) f.date_issued ||= date;
    if (
      date ||
      ref.test(line) ||
      /^(?:tax invoice|invoice|receipt|purchase order|cash memo|bill|gstin|date|phone|tel|time|address|contact|www\.|vendor:|supplier:|seller:|merchant:|from:|order id|cashier|item\b.*(?:amount|price)|description\b.*(?:amount|price))/i.test(
        line,
      )
    )
      continue;
    const match = line.match(
      /(?:^|\s|:|[₹$€£]|INR|USD|GBP|EUR|Rs\.?)\s*([\d,]+(?:\.\d{1,2})?)\s*(?:INR|USD|EUR|GBP|AED|CAD|AUD|SGD)?$/i,
    );
    if (!match) {
      if (!f.vendor && /[a-z]/i.test(line)) f.vendor = line.slice(0, 150);
      continue;
    }
    const amount = match[1].replaceAll(',', '');
    if (!amount || +amount >= 1e10) continue;
    const label = line
      .slice(0, match.index)
      .trim()
      .replace(/(?:\b(?:INR|USD|EUR|GBP|CAD|AUD|SGD|AED|Rs\.?)|[:₹$€£-])+$/i, '')
      .trim();
    if (/^(sub\s*total|net amount|taxable (?:value|amount))/i.test(label)) f.subtotal = amount;
    else if (/^total tax/i.test(label)) taxTotal = amount;
    else if (
      /^(?:grand\s*total|invoice total|amount (?:due|paid|payable)|net (?:payable|total)|balance due|total)/i.test(
        label,
      )
    )
      f.total = amount;
    else if (/^(?:tax|[cis]?gst|vat|sales tax)\b/i.test(label))
      f.tax = (+f.tax + +amount).toFixed(2);
    else if (/^(?:discount|savings)/i.test(label)) f.discount = amount;
    else {
      if (
        !summary &&
        f.items.length < 200 &&
        /[a-z]/i.test(label) &&
        !/^(?:card|cash|upi|change|visa|paid|balance|ref|transaction|account|table|qty|token|customer|store)\b/i.test(
          label,
        )
      )
        f.items.push({ description: label.slice(0, 180), amount });
      continue;
    }
    summary = true;
  }
  if (taxTotal) f.tax = taxTotal;
  f.category = predict([f.vendor, ...f.items.map((i) => i.description)].join(' '), model);
  return f;
}
