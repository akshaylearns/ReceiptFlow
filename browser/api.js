// Browser-only adapter. Each visitor has a separate, device-local IndexedDB.
import { iso, moveDate, issues, dialog } from './ui.js';
import { extract } from './extract.js';
import { recognize } from './recognize.js';

export const hosted = true;
let dataset,
  db,
  currentUrls = [];
const cents = (n) => Math.round(Number(n) * 100);
const normal = (s) => s.toLocaleLowerCase('en').replace(/[^\p{L}\p{N}]/gu, '');
function identity(f) {
  const vendor = normal(f.vendor),
    ref = normal(f.number);
  if (!vendor || (!ref && (!f.date_issued || f.total == null))) return null;
  return [
    f.kind === 'Purchase order' ? 'order' : 'expense',
    vendor,
    ref || [f.date_issued, f.currency, cents(f.total)].join('/'),
  ].join('|');
}
function mark(rows) {
  const seen = new Map();
  const ordered = [...rows].sort(
    (a, b) => Number(b.status === 'Verified') - Number(a.status === 'Verified') || a.id - b.id,
  );
  for (const doc of ordered) {
    const key = identity(doc.fields);
    doc.duplicate_of = key ? seen.get(key) || null : null;
    if (doc.status !== 'Verified') doc.status = doc.duplicate_of ? 'Duplicate' : 'Needs review';
    if (key && !doc.duplicate_of) seen.set(key, doc.id);
  }
  return rows;
}

async function initialize() {
  const response = await fetch(new URL('dataset.json', import.meta.url));
  if (!response.ok) throw new Error('Sample data could not be loaded.');
  dataset = await response.json();
  db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('receiptflow-v1', 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore('documents', {
        keyPath: 'id',
        autoIncrement: true,
      });
      store.createIndex('workspace', 'workspace');
      req.result.createObjectStore('previews');
      const first = new Date(dataset.today + 'T12:00:00');
      for (const doc of dataset.examples) {
        const date = new Date(doc.fields.date_issued + 'T12:00:00');
        const days = Math.round((date - first) / 86400000);
        const stamp = iso(moveDate(new Date(), days));
        doc.raw_text = doc.raw_text.replace(doc.fields.date_issued, stamp);
        doc.fields.date_issued = stamp;
        doc.workspace = 'demo';
        store.add(doc);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function transaction(workspace, change) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['documents', 'previews'], change ? 'readwrite' : 'readonly');
    const store = tx.objectStore('documents'),
      previews = tx.objectStore('previews');
    const req = store.index('workspace').getAll(workspace);
    let value;
    req.onsuccess = () => {
      try {
        const rows = mark(req.result.reverse());
        if (change)
          change(rows, store, previews, (v) => {
            value = v;
          });
        else value = rows;
      } catch (error) {
        reject(error);
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve(value);
    tx.onabort = () =>
      reject(
        tx.error || new Error('Storage unavailable. Check browser permissions and free space.'),
      );
  });
}
async function detail(id, workspace) {
  const doc = (await transaction(workspace)).find((d) => d.id === id);
  if (!doc) throw new Error('Document no longer available.');
  const scans = await new Promise((resolve, reject) => {
    const req = db.transaction('previews').objectStore('previews').get(id);
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
  revoke();
  currentUrls = scans.map((blob) => URL.createObjectURL(blob));
  return { ...doc, urls: currentUrls };
}
function revoke() {
  currentUrls.forEach((url) => URL.revokeObjectURL(url));
  currentUrls = [];
}
dialog.addEventListener('close', revoke);
export const preview = (doc, page) => doc.urls[page - 1];

function eligible(rows, p) {
  return rows
    .filter(
      (d) =>
        d.status === 'Verified' &&
        d.fields.kind !== 'Purchase order' &&
        d.fields.currency === p.currency,
    )
    .map((d) => d.fields)
    .sort((a, b) => b.date_issued.localeCompare(a.date_issued));
}
function report(rows, p) {
  const result = {
    count: 0,
    total: 0,
    tax: 0,
    previous: 0,
    daily: Object.create(null),
    vendors: Object.create(null),
    categories: Object.create(null),
  };
  const days = 1 + Math.round((new Date(p.end) - new Date(p.start)) / 86400000);
  const previous = iso(moveDate(new Date(p.start + 'T12:00:00'), -days));
  for (const f of eligible(rows, p)) {
    if (f.date_issued > p.end) continue;
    const amount = cents(f.total);
    if (f.date_issued < p.start) {
      if (f.date_issued >= previous) result.previous += amount;
      continue;
    }
    result.count++;
    result.total += amount;
    result.tax += cents(f.tax);
    for (const [key, name] of [
      ['daily', f.date_issued],
      ['vendors', f.vendor],
      ['categories', f.category],
    ]) {
      result[key][name] = (result[key][name] || 0) + amount;
    }
  }
  return result;
}
export async function csv(p) {
  const items = eligible(await transaction(p.workspace), p).filter(
    (f) => f.date_issued >= p.start && f.date_issued <= p.end,
  );
  const quote = (value) => {
    let s = String(value ?? '');
    if (/^\s*[=+@-]|^[\n\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  const rows = [
    [
      'Date',
      'Vendor',
      'Type',
      'Reference',
      'Category',
      'Currency',
      'Subtotal',
      'Tax',
      'Discount',
      'Total',
    ],
    ...items.map((f) => [
      f.date_issued,
      f.vendor,
      f.kind,
      f.number,
      f.category,
      f.currency,
      f.subtotal,
      f.tax,
      f.discount,
      f.total,
    ]),
  ];
  return URL.createObjectURL(
    new Blob(['\uFEFF' + rows.map((row) => row.map(quote).join(',')).join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    }),
  );
}
function unique(rows, digest) {
  const found = rows.find((doc) => doc.digest === digest);
  if (found)
    throw Object.assign(new Error('This file is already in this workspace.'), {
      existing: found.id,
    });
}
export async function api(path, p = {}, method = 'GET', body) {
  if (!db) await initialize();
  const { workspace } = p;
  if (path === 'options') return dataset.options;
  if (path === 'reports') return report(await transaction(workspace), p);
  if (path === 'documents' && method === 'GET') return transaction(workspace);
  if (method === 'POST') {
    const file = body.get('file');
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    const digest = Array.from(new Uint8Array(hash)).join('.');
    unique(await transaction(workspace), digest);
    const { scans, ...content } = await recognize(file);
    const fields = extract(content.raw_text, dataset.model);
    const added = await transaction(workspace, (rows, store, previews, done) => {
      unique(rows, digest);
      const req = store.add({
        ...content,
        workspace,
        fields,
        digest,
        filename: file.name,
        version: 1,
        status: 'Needs review',
      });
      req.onsuccess = () => {
        previews.put(scans, req.result);
        done(req.result);
      };
    });
    return detail(added, workspace);
  }
  const id = Number(path.split('/')[1]);
  if (method === 'GET') return detail(id, workspace);
  return transaction(workspace, (rows, store, previews, done) => {
    const doc = rows.find((d) => d.id === id);
    if (!doc || doc.version !== (body?.version ?? p.version))
      throw new Error('This document changed. Reopen it before continuing.');
    if (method === 'DELETE') {
      store.delete(id);
      previews.delete(id);
      return;
    }
    const { verify, fields } = body;
    if (verify && issues(fields).length) throw new Error(issues(fields).join(' '));
    const key = identity(fields);
    if (
      verify &&
      key &&
      rows.some((d) => d.id !== id && d.status === 'Verified' && identity(d.fields) === key)
    )
      throw new Error('A matching document is already verified. Check the vendor and reference.');
    doc.fields = fields;
    doc.version++;
    doc.status = verify ? 'Verified' : 'Needs review';
    store.put(doc);
    done(doc);
  });
}
