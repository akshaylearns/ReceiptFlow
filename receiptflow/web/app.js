import { api, csv, hosted } from './api.js';
import { icon, logo } from './icons.js';
import { charts, drawPlot } from './charts.js';
import { $, $$, esc, day, iso, moveDate, money, select, dot, dialog, modal, toast } from './ui.js';
import { review, upload } from './review.js';

const main = $('#main');
const periods = [
  'Last 30 days',
  'Last 7 days',
  'This month',
  'Last month',
  'This year',
  'Custom dates',
];
const state = {
  workspace: localStorage.getItem('rf-workspace') === 'personal' ? 'personal' : 'demo',
  currency: localStorage.getItem('rf-currency') || 'INR',
  period: periods[0],
  status: 'All statuses',
  category: 'All categories',
  kind: 'All types',
  q: '',
  page: 0,
  tab: 'All',
};
const params = () => ({ workspace: state.workspace });
const route = () =>
  ['documents', 'reports'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
const workspaceName = () => (state.workspace === 'demo' ? 'Demo workspace' : 'My workspace');
let renderId = 0;
let options,
  docs = [],
  report;
function range() {
  let end = new Date(),
    start = moveDate(end, -29);
  if (state.period === periods[1]) start = moveDate(end, -6);
  if (state.period === periods[2]) start = new Date(end.getFullYear(), end.getMonth(), 1);
  if (state.period === periods[3]) {
    start = new Date(end.getFullYear(), end.getMonth() - 1, 1);
    end = new Date(end.getFullYear(), end.getMonth(), 0);
  }
  if (state.period === periods[4]) start = new Date(end.getFullYear(), 0, 1);
  return {
    ...params(),
    currency: state.currency,
    ...(state.period === periods[5] ? state.custom : { start: iso(start), end: iso(end) }),
  };
}
const context = {
  params,
  refresh: render,
  open: openDocument,
  workspaceName,
  get options() {
    return options;
  },
};
async function openDocument(id) {
  try {
    review(await api('documents/' + id, params()), context);
  } catch (e) {
    toast(e.message);
  }
}
for (const e of $$('[data-icon]'))
  e.insertAdjacentHTML('afterbegin', icon(e.dataset.icon, e.id === 'help' ? 21 : 18));
function drawWorkspace() {
  $('#workspace').innerHTML =
    `<span class="avatar">${state.workspace === 'demo' ? 'D' : 'M'}</span><span>${workspaceName()}</span>${icon('down', 15)}`;
  $('#workspace').setAttribute('aria-label', 'Switch workspace. ' + workspaceName());
  $('#spaces').innerHTML = ['demo', 'personal']
    .map(
      (value, i) =>
        `<button data-space="${value}"><div><b>${i ? 'My workspace' : 'Demo workspace'}</b><small>${i ? 'Your own documents' : 'Explore sample expenses'}</small></div>${value === state.workspace ? icon('check') : ''}</button>`,
    )
    .join('');
  for (const b of $$('[data-space]'))
    b.onclick = () => {
      state.workspace = b.dataset.space;
      localStorage.setItem('rf-workspace', state.workspace);
      reset();
      drawWorkspace();
      render();
    };
}
function toggleMenu(open) {
  $('#spaces').hidden = !open;
  $('#workspace').setAttribute('aria-expanded', open);
}
document.addEventListener('click', (e) =>
  toggleMenu(e.target.closest('#workspace') ? $('#spaces').hidden : false),
);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') toggleMenu(false);
});
$('#help').onclick = () =>
  modal(
    'How ReceiptFlow works',
    `<div class="body prose">
<h3>Choose a workspace</h3><p>Explore sample expenses in Demo workspace. Switch to My workspace for an empty collection. Their data stays separate.</p>
<h3>Upload and review</h3><p>Upload a receipt, invoice or purchase order. Check the suggested fields against the original, then save a draft or verify the document. Enter each item’s full line amount before tax.</p>
<h3>Track your spending</h3><p>Only verified receipts and invoices count toward reports. Choose the matching currency and date range. Duplicate references and incorrect totals need attention before verification.</p>
<h3>Where your files go</h3><p>${hosted ? 'This demo processes documents in this browser. Clearing site data removes your saved documents. Use sample files on shared devices.' : 'This local edition stores files and edits in the application database. Keep this single-user service on your own computer.'}</p>
${hosted ? '' : '<a href="/docs" target="_blank" rel="noopener">Explore the REST API</a>'}</div>`,
  );

function reset() {
  Object.assign(state, {
    status: 'All statuses',
    category: 'All categories',
    kind: 'All types',
    q: '',
    page: 0,
    tab: 'All',
  });
}
function customRange() {
  const { start, end } = range();
  modal(
    'Custom dates',
    `<form id="dateForm" class="body"><div class="pair"><label>From<input type="date" name="start" min="1900-01-01" max="9999-12-31" value="${start}" required></label><label>Through<input type="date" name="end" min="1900-01-01" max="9999-12-31" value="${end}" required></label></div><p class="error"></p><button class="primary">Apply dates</button></form>`,
  );
  $('#dateForm').onsubmit = (e) => {
    e.preventDefault();
    const dates = Object.fromEntries(new FormData(e.target));
    if (dates.start > dates.end) {
      $('.error', dialog).textContent = 'Choose a start date before the end date.';
      return;
    }
    state.custom = dates;
    state.period = periods[5];
    dialog.close();
    render();
  };
}
function heading(page) {
  const title = { overview: 'Overview', documents: 'Documents', reports: 'Reports' }[page];
  const filter =
    page === 'documents'
      ? ''
      : select('period', 'Reporting period', periods, state.period, icon('date'));
  return `<div class="title row"><h1>${title}</h1><div class="actions">${filter}${
    page === 'reports'
      ? `<button class="secondary" id="print">${icon('print')}Print</button><button class="primary" id="export">${icon('export')}Export CSV</button>`
      : `<button class="primary" id="upload">${icon('upload')}Upload document</button>`
  }</div></div>
    ${state.period === periods[5] && page !== 'documents' ? `<button id="editDates" class="link">${day(state.custom.start)} – ${day(state.custom.end)}</button>` : ''}`;
}
function table(rows) {
  if (!rows.length)
    return `<div class="empty">${icon('files', 32)}<h3>${docs.length ? 'No matching documents' : 'No documents yet'}</h3><p>${docs.length ? 'Try another search or filter.' : 'Upload your first receipt, invoice or purchase order.'}</p></div>`;
  return `<table><thead><tr><th>Vendor</th><th>Type</th><th>Date</th><th>Category</th><th class="numeric">Amount</th><th>Status</th><th aria-label="Open"></th></tr></thead>
    <tbody>${rows
      .map((doc) => {
        const f = doc.fields;
        const [style, symbol] =
          doc.status === 'Verified'
            ? ['green', 'verified']
            : doc.status === 'Duplicate'
              ? ['red', 'copy']
              : ['amber', 'clock'];
        return `<tr data-id="${doc.id}"><td><div class="vendor">${logo(f.vendor, doc.source === 'Sample')}<div><button class="openDoc">${esc(f.vendor || 'Unknown vendor')}</button><small>${esc(f.number || doc.filename)}</small></div></div></td>
      <td>${esc(f.kind)}</td><td>${day(f.date_issued)}</td><td><span class="inline">${dot(f.category)}${esc(f.category)}</span></td>
      <td class="numeric">${money(f.total, f.currency)}</td><td><span class="status ${style}">${icon(symbol, 15)}${doc.status}</span></td>
      <td>${icon('right', 17)}</td></tr>`;
      })
      .join('')}</tbody></table>`;
}
function bindRows() {
  for (const row of $$('[data-id]')) row.onclick = () => openDocument(row.dataset.id);
}
function overview() {
  const pending = docs.filter((d) => d.status !== 'Verified');
  return `<section class="card library"><div class="tablehead row"><h2>Recent documents</h2><div class="actions">
    <button id="pending" class="secondary slim ${state.tab === 'Review' ? 'active' : ''}" aria-pressed="${state.tab === 'Review'}">${icon('clock', 16)}Needs review <b>${pending.length}</b></button>
    <a href="#documents" class="link">View all</a></div></div>${table((state.tab === 'Review' ? pending : docs).slice(0, 6))}</section>`;
}
function library() {
  return `<section class="card library"><div class="toolbar">
    <label class="search">${icon('search', 19)}<input id="query" type="search" placeholder="Search vendor, item or reference" aria-label="Search documents" value="${esc(state.q)}"></label>
    ${select('status', 'Status', ['All statuses', 'Needs review', 'Duplicate', 'Verified'], state.status)}
    ${select('kind', 'Document type', ['All types', ...options.kinds], state.kind)}
    ${select('category', 'Category', ['All categories', ...options.categories], state.category)}
    <button class="link" id="clear">Clear</button></div><div id="results"></div></section>`;
}
function results() {
  const matches = docs.filter((d) => {
    const f = d.fields;
    return (
      (state.status === 'All statuses' || d.status === state.status) &&
      (state.kind === 'All types' || f.kind === state.kind) &&
      (state.category === 'All categories' || f.category === state.category) &&
      [
        d.filename,
        f.vendor,
        f.number,
        f.date_issued,
        f.category,
        ...f.items.map((i) => i.description),
      ]
        .join(' ')
        .toLowerCase()
        .includes(state.q.trim().toLowerCase())
    );
  });
  state.page = Math.min(state.page, Math.max(0, Math.ceil(matches.length / 10) - 1));
  const offset = state.page * 10;
  $('#results').innerHTML =
    table(matches.slice(offset, offset + 10)) +
    `<div class="pagination row"><span>${matches.length ? offset + 1 : 0}–${Math.min(offset + 10, matches.length)} of ${matches.length} documents</span><div class="actions"><button class="secondary slim" id="prev" ${offset ? '' : 'disabled'}>Previous</button><button class="secondary slim" id="next" ${offset + 10 >= matches.length ? 'disabled' : ''}>Next</button></div></div>`;
  bindRows();
  $('#prev').onclick = () => {
    state.page--;
    results();
  };
  $('#next').onclick = () => {
    state.page++;
    results();
  };
}
function reports(filters) {
  const lines = Object.entries(report.vendors).sort((a, b) => b[1] - a[1]);
  return `<div class="card library"><div class="tablehead row"><h2>Expenses by vendor</h2><span class="muted">${day(filters.start)} – ${day(filters.end)}</span></div>
  <div class="reportIntro">Verified receipts and invoices in ${filters.currency} · Tax included ${money(report.tax / 100, filters.currency)} · Purchase orders excluded</div>
  ${lines.map(([vendor, amount]) => `<div class="vendorBar"><span>${esc(vendor)}</span><div><i style="width:${(100 * amount) / (lines[0][1] || 1)}%"></i></div><b>${money(amount / 100, filters.currency)}</b></div>`).join('') || '<div class="empty">No verified expenses in this period.</div>'}</div>`;
}
async function render() {
  const id = ++renderId,
    page = route();
  for (const a of $$('nav a')) {
    if (a.hash === '#' + page) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  try {
    options ||= await api('options');
    if (!options.currencies.includes(state.currency)) state.currency = 'INR';
    const filters = range();
    const data = await Promise.all([
      api('documents', params()),
      page === 'documents' ? null : api('reports', filters),
    ]);
    if (id !== renderId) return;
    [docs, report] = data;
    main.innerHTML =
      heading(page) +
      (page === 'documents'
        ? library()
        : charts(report, filters, options) + (page === 'overview' ? overview() : reports(filters)));
    if (page !== 'reports') $('#upload').onclick = () => upload(context);
    if (page === 'documents') {
      for (const key of ['kind', 'status', 'category'])
        $('#' + key).onchange = (e) => {
          state[key] = e.target.value;
          state.page = 0;
          results();
        };
      $('#query').oninput = (e) => {
        state.q = e.target.value;
        state.page = 0;
        results();
      };
      $('#clear').onclick = () => {
        reset();
        render();
      };
      results();
    } else {
      drawPlot(report, filters);
      $('#currency').onchange = (e) => {
        state.currency = e.target.value;
        localStorage.setItem('rf-currency', state.currency);
        render();
      };
      $('#period').onchange = (e) => {
        if (e.target.value === periods[5]) {
          e.target.value = state.period;
          customRange();
        } else {
          state.period = e.target.value;
          render();
        }
      };
      if ($('#editDates')) $('#editDates').onclick = customRange;
      $('#categoryHelp').onclick = () =>
        modal(
          'Spending by category',
          '<div class="body prose"><p>Each segment shows a category’s share of verified expenses for the selected period and currency. Drafts, duplicate copies and purchase orders are excluded. The chart compares spending with the preceding period of equal length.</p></div>',
        );
      if (page === 'overview') {
        $('#pending').onclick = () => {
          state.tab = state.tab === 'All' ? 'Review' : 'All';
          render();
        };
        bindRows();
      } else {
        $('#print').onclick = () => window.print();
        $('#export').onclick = async () => {
          const link = document.createElement('a');
          link.href = await csv(filters);
          link.download =
            'receiptflow-' + filters.currency + '-' + filters.start + '-' + filters.end + '.csv';
          link.click();
          if (hosted) setTimeout(() => URL.revokeObjectURL(link.href), 5000);
        };
      }
    }
  } catch (e) {
    main.innerHTML = `<div class="card empty"><h2>Couldn’t open the workspace</h2><p>${esc(e.message)}</p><button class="primary" id="retry">Retry</button></div>`;
    $('#retry').onclick = render;
  }
}
window.addEventListener('hashchange', () => {
  dialog.close();
  reset();
  render();
  window.scrollTo(0, 0);
});
drawWorkspace();
render();
