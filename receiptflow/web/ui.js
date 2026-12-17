import { icon } from './icons.js';
export const $ = (selector, parent = document) => parent.querySelector(selector);
export const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];
export const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const iso = (date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
export const moveDate = (date, n) => {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
};
export const day = (date, year = true) =>
  date
    ? new Date(date + 'T12:00:00').toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: year ? 'numeric' : undefined,
      })
    : 'No date';
export const money = (value, currency, decimals = true) =>
  value == null
    ? '—'
    : new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
        style: 'currency',
        currency,
        minimumFractionDigits: decimals ? 2 : 0,
        maximumFractionDigits: decimals ? 2 : 0,
      }).format(value);
export const select = (id, label, items, selected, prepend = '') =>
  `<span class="select">${prepend}<select aria-label="${label}" id="${id}" name="${id}">${items.map((v) => `<option ${v === selected ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>${icon('down', 15)}</span>`;
export const dialog = $('#dialog');
export function modal(title, content, cls = '') {
  dialog.className = cls;
  dialog.innerHTML = `<div class="modalHead"><h2 id="dialogTitle">${title}</h2><button class="icon" id="close" title="Close" aria-label="Close">${icon('close', 21)}</button></div>${content}`;
  $('#close').onclick = () => dialog.close();
  if (!dialog.open) dialog.showModal();
}
let timer;
export function toast(message) {
  clearTimeout(timer);
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  timer = setTimeout(() => ($('#toast').hidden = true), 4000);
}
export const colors = {
  Software: '#3568f4',
  Travel: '#20bc99',
  Office: '#9670f5',
  'Food & dining': '#ffac43',
  Utilities: '#5fc9f4',
  Other: '#8494ae',
};
export const dot = (c) => `<i class="dot" style="background:${colors[c]}"></i>`;
export function issues(f) {
  const errors = [];
  const cents = (n) => Math.round(Number(n) * 100);
  if (!f.vendor.trim()) errors.push('Enter a vendor.');
  if (!f.date_issued) errors.push('Enter the document date.');
  if (f.total == null) errors.push('Enter the total.');
  const sum = f.items.reduce((s, i) => s + cents(i.amount), 0);
  const base = f.subtotal == null ? (f.items.length ? sum : null) : cents(f.subtotal);
  if (f.items.length && base !== sum)
    errors.push('Line items add up to ' + money(sum / 100, f.currency) + '. Check the subtotal.');
  const expected = base + cents(f.tax) - cents(f.discount);
  if (f.total != null && base != null && expected !== cents(f.total))
    errors.push(
      'Subtotal plus tax minus discount is ' +
        money(expected / 100, f.currency) +
        '. Check the total.',
    );
  return errors;
}
