import { icon } from './icons.js';
import { colors, moveDate, iso, day, money, dot, select, $ } from './ui.js';

export function charts(report, range, options) {
  const { total, previous, categories, count } = report;
  const { currency, start, end } = range;
  const delta = previous ? ((total - previous) * 100) / previous : null;
  const split = Object.entries(categories).sort((a, b) => b[1] - a[1]);
  let offset = 0;
  const rings = split
    .filter(([, value]) => value > 0)
    .map(([label, value]) => {
      const share = (100 * value) / total;
      const gap = Math.min(1, share / 4);
      const arc = `<circle cx="100" cy="100" r="82" pathLength="100" stroke="${colors[label]}" stroke-dasharray="${share - gap} ${100 - share + gap}" stroke-dashoffset="${-offset - gap / 2}"><title>${label} · ${share.toFixed(1)}%</title></circle>`;
      offset += share;
      return arc;
    });
  const amount = money(total / 100, currency);
  const comparison =
    delta == null
      ? 'No expenses in the previous period'
      : `<strong class="delta ${delta < 0 ? 'fall' : ''}">${icon('uptrend', 15)} ${Math.abs(delta).toFixed(1)}% ${delta < 0 ? 'lower' : 'higher'}</strong> vs previous period`;
  return `<section class="cards" aria-label="Verified spending from ${day(start)} to ${day(end)}">
    <div class="card hero">
      <div class="row"><span class="eyebrow">${icon('wallet', 20)} Total expenses</span>${select('currency', 'Report currency', options.currencies, currency)}</div>
      <div class="amount">${amount.slice(0, -3)}<span>${amount.slice(-3)}</span></div>
      <div class="comparison">${comparison}</div>
      <div id="plot"></div>
    </div>
    <div class="card breakdown">
      <div class="row"><h2>Spending by category</h2><button id="categoryHelp" class="icon" aria-label="About spending by category" title="About spending by category">${icon('help', 18)}</button></div>
      <div class="distribution">
      <div class="donut"><svg viewBox="0 0 200 200" aria-hidden="true" fill="none" stroke-width="30">${total ? rings.join('') : '<circle cx="100" cy="100" r="82" stroke="#edf1f8"/>'}</svg>
      <div><strong>${count}</strong><span>Expenses</span></div></div>
      <div class="legend">${split.map(([cat, n]) => `<div>${dot(cat)}<span>${cat}</span><b title="${money(n / 100, currency)}">${total ? Math.round((100 * n) / total) : 0}%</b></div>`).join('') || '<p>Verify a receipt or invoice to see your spending here.</p>'}</div>
      </div>
    </div>
  </section>`;
}

export function drawPlot(report, range) {
  const plot = $('#plot');
  const first = new Date(range.start + 'T12:00:00');
  const days = 1 + Math.round((new Date(range.end + 'T12:00:00') - first) / 86400000);
  const step = Math.ceil(days / 31);
  const points = Array.from({ length: Math.ceil(days / step) }, (_, i) => {
    const start = iso(moveDate(first, i * step));
    const end = iso(moveDate(first, Math.min((i + 1) * step - 1, days - 1)));
    const amount = Object.entries(report.daily).reduce(
      (n, [key, v]) => n + (key >= start && key <= end ? v : 0),
      0,
    );
    return { start, end, amount };
  });
  const max = Math.max(1, ...points.map((p) => p.amount));
  const w = 640;
  const x = (i) => (points.length === 1 ? w / 2 : (i * w) / (points.length - 1));
  const y = (i) => 104 - 91 * (points[i].amount / max);
  // Cubic segments with horizontal tangents keep the curve between adjacent values.
  let line = 'M' + x(0) + ' ' + y(0);
  for (let i = 1; i < points.length; i++) {
    const d = (x(i) - x(i - 1)) * 0.46;
    line +=
      ' C' +
      (x(i - 1) + d) +
      ' ' +
      y(i - 1) +
      ' ' +
      (x(i) - d) +
      ' ' +
      y(i) +
      ' ' +
      x(i) +
      ' ' +
      y(i);
  }
  const ticks = Math.min(points.length, 6);
  plot.innerHTML = `<svg class="plot" viewBox="0 0 640 118" preserveAspectRatio="none" role="img" aria-label="Verified expenses per ${step === 1 ? 'day' : step + ' days'}">
    <defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#9dd7ff" stop-opacity=".55"/><stop offset="100%" stop-color="#8cccff" stop-opacity="0"/></linearGradient></defs>
    ${[16, 59, 102].map((y) => `<path d="M0 ${y}H640" stroke="#fff" opacity=".22" stroke-dasharray="4 5"/>`).join('')}
    <path d="${line} L640 118 H0 Z" fill="url(#fill)"/>
    <path d="${line}" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    </svg>
    <div class="ticks">${Array.from({ length: ticks }, (_, i) => '<span>' + day(points[Math.round((i * (points.length - 1)) / Math.max(ticks - 1, 1))].start, false) + '</span>').join('')}</div>
    <div class="marker"></div><div class="bubble" hidden></div>`;
  const marker = $('.marker', plot),
    bubble = $('.bubble', plot);
  let current = points.length - 1;
  function highlight(i, show) {
    current = i;
    marker.style.left = (x(i) / w) * 100 + '%';
    marker.style.top = (y(i) / 118) * $('.plot', plot).clientHeight + 'px';
    bubble.hidden = !show;
    bubble.style.left = 'clamp(78px,' + (x(i) / w) * 100 + '%,100% - 78px)';
    const p = points[i];
    bubble.textContent =
      day(p.start, false) +
      (p.start === p.end ? '' : ' – ' + day(p.end, false)) +
      ' · ' +
      money(p.amount / 100, range.currency);
  }
  highlight(current, false);
  plot.tabIndex = 0;
  plot.setAttribute('aria-label', 'Expense chart. Use the left and right keys to explore.');
  plot.onpointermove = (e) =>
    highlight(
      Math.max(
        0,
        Math.min(
          points.length - 1,
          Math.round(
            ((e.clientX - plot.getBoundingClientRect().left) / plot.clientWidth) *
              (points.length - 1),
          ),
        ),
      ),
      true,
    );
  plot.onfocus = () => highlight(current, true);
  plot.onblur = plot.onpointerleave = () => highlight(points.length - 1, false);
  plot.onkeydown = (e) => {
    if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      highlight(
        Math.max(0, Math.min(points.length - 1, current + (e.key === 'ArrowRight' ? 1 : -1))),
        true,
      );
    }
  };
}
