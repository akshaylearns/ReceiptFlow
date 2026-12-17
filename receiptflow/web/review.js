import { api, preview, hosted } from './api.js';
import { icon } from './icons.js';
import { $, $$, esc, modal, dialog, toast, select, issues } from './ui.js';

export function upload(ctx) {
  modal(
    'Upload document',
    `<div class="body">
    <p class="intro">Add a receipt, invoice or purchase order to <b>${ctx.workspaceName()}</b>.</p>
    <input id="file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt" hidden>
    <button id="drop"><span class="uploadIcon">${icon('upload', 26)}</span><b>Drop a file here or <span>browse</span></b><small>PDF, JPG, PNG, WebP or TXT · Up to 10 MB and 5 pages</small></button>
    <p class="muted">${hosted ? 'Processed and saved in this browser. Clearing site data removes your files.' : 'Processed locally and saved in your database.'} Check the extracted fields before verifying.</p>
    <button class="link" id="sample">${icon('doc', 17)}Try a sample invoice</button>
    <div class="error" role="alert"></div></div>`,
  );
  const drop = $('#drop'),
    input = $('#file'),
    error = $('.error', dialog);
  drop.onclick = () => input.click();
  input.onchange = () => process(input.files[0]);
  drop.ondragover = (e) => {
    e.preventDefault();
    drop.classList.add('drag');
  };
  drop.ondragleave = () => drop.classList.remove('drag');
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove('drag');
    process(e.dataTransfer.files[0]);
  };
  $('#sample').onclick = async () => {
    try {
      const response = await fetch('./static/sample-invoice.png');
      if (!response.ok) throw new Error('Sample unavailable.');
      await process(new File([await response.blob()], 'sample-invoice.png', { type: 'image/png' }));
    } catch (e) {
      error.textContent = e.message;
    }
  };
  async function process(file) {
    if (!file || drop.disabled) return;
    if (file.size > 10485760 || !file.size) {
      error.textContent = 'Choose a nonempty file up to 10 MB.';
      return;
    }
    const form = new FormData();
    form.append('file', file);
    const original = drop.innerHTML;
    drop.disabled = true;
    $('#sample').disabled = true;
    $('#close').disabled = true;
    dialog.oncancel = (e) => e.preventDefault();
    error.textContent = '';
    drop.innerHTML =
      '<span class="spinner"></span><b>Reading your document…</b><small>Large scans may take a moment.</small>';
    try {
      const doc = await api('documents', ctx.params(), 'POST', form);
      await ctx.refresh();
      review(doc, ctx);
    } catch (e) {
      error.textContent = e.message;
      if (e.existing) {
        const open = document.createElement('button');
        open.className = 'link';
        open.textContent = 'Open existing document';
        open.onclick = () => ctx.open(e.existing);
        error.append(' ', open);
      }
      input.value = '';
      drop.innerHTML = original;
      drop.disabled = false;
      $('#sample').disabled = false;
      $('#close').disabled = false;
    } finally {
      dialog.oncancel = null;
    }
  }
}

const numberInput = (name, value, required = false) =>
  `<input name="${name}" type="number" min="0" max="9999999999.99" step=".01" inputmode="decimal" placeholder="0.00" value="${esc(value)}" ${required ? 'required' : ''} aria-label="${name}">`;
const itemRow = (item = {}) =>
  `<div class="item"><input aria-label="Item description" required name="description" maxlength="180" placeholder="Item description" value="${esc(item.description)}">${numberInput('amount', item.amount, true)}<button class="icon remove" type="button" aria-label="Remove item">${icon('close', 17)}</button></div>`;

export function review(doc, ctx) {
  const f = doc.fields,
    o = ctx.options;
  const hasImage = !['Text', 'Sample'].includes(doc.source);
  const raw = `<pre id="raw" ${hasImage ? 'hidden' : ''}>${esc(doc.raw_text || 'No text detected. Enter the details manually.')}</pre>`;
  const images = hasImage
    ? Array.from(
        { length: doc.pages },
        (_, i) =>
          `<img alt="Original page ${i + 1}" loading="lazy" src="${esc(preview(doc, i + 1, ctx.params().workspace))}">`,
      ).join('')
    : '';
  modal(
    'Review document',
    `<form id="edit">
    <div class="reviewGrid">
      <section class="original">
        <div class="row"><b>${esc(doc.filename)}</b>${hasImage ? '<button id="toggleText" class="link" type="button">Show text</button>' : ''}</div>
        <p class="muted">${esc(doc.source)} ${doc.confidence != null ? ' · ' + doc.confidence + '% mean OCR confidence' : ''}</p>
        <div id="scans">${images}</div>${raw}
      </section>
      <section class="fields">
        ${doc.duplicate_of ? `<p class="notice">Possible duplicate. <button type="button" class="link" id="match">Open matching document</button></p>` : ''}
        <div class="pair"><label>Vendor<input name="vendor" maxlength="150" value="${esc(f.vendor)}"></label>
          <label>Reference number<input name="number" maxlength="80" value="${esc(f.number)}"></label></div>
        <div class="pair"><label>Type${select('kindEdit', 'Type', o.kinds, f.kind)}</label>
          <label>Date<input type="date" name="date_issued" max="9999-12-31" value="${esc(f.date_issued)}"></label></div>
        <div class="pair"><label>Category${select('categoryEdit', 'Category', o.categories, f.category)}</label>
          <label>Currency${select('currencyEdit', 'Currency', o.currencies, f.currency)}</label></div>
        <div class="row itemHead"><h3>Line items</h3><button type="button" id="add" class="link">${icon('plus', 16)}Add item</button></div>
        <div id="items">${f.items.map(itemRow).join('')}</div>
        <div class="pair"><label>Subtotal${numberInput('subtotal', f.subtotal)}</label><label>Tax${numberInput('tax', f.tax)}</label></div>
        <div class="pair"><label>Discount${numberInput('discount', f.discount)}</label><label>Total${numberInput('total', f.total)}</label></div>
        <div class="notice" id="issues" role="status"></div>
      </section>
    </div>
    <div class="modalFoot"><button class="icon danger" type="button" id="delete" aria-label="Delete document" title="Delete document">${icon('trash')}</button>
    <div class="error" role="alert"></div><div class="actions"><button class="secondary" name="draft">${doc.status === 'Verified' ? 'Move to review' : 'Save draft'}</button><button class="primary" name="verify">${icon('check')}${doc.status === 'Verified' ? 'Save changes' : 'Verify'}</button></div></div>
  </form>`,
    'wide',
  );
  if (hasImage)
    $('#toggleText').onclick = (e) => {
      $('#raw').hidden = !$('#raw').hidden;
      $('#scans').hidden = !$('#raw').hidden;
      e.currentTarget.textContent = $('#raw').hidden ? 'Show text' : 'Show original';
    };
  if ($('#match')) $('#match').onclick = () => ctx.open(doc.duplicate_of);
  const form = $('#edit'),
    error = $('.error', form);
  function fields() {
    const values = new FormData(form);
    const data = Object.fromEntries(
      ['vendor', 'number', 'date_issued', 'subtotal', 'total', 'discount', 'tax'].map((key) => [
        key,
        values.get(key).trim() || null,
      ]),
    );
    data.vendor ||= '';
    data.number ||= '';
    data.tax ||= '0';
    data.discount ||= '0';
    for (const key of ['kind', 'currency', 'category']) data[key] = values.get(key + 'Edit');
    data.items = $$('.item', form).map((row) => ({
      description: $('[name=description]', row).value.trim(),
      amount: $('[name=amount]', row).value,
    }));
    return data;
  }
  function validate() {
    const warnings = issues(fields());
    $('#issues').hidden = !warnings.length;
    $('#issues').textContent = warnings.join(' ');
  }
  validate();
  form.oninput = validate;
  $('#add').onclick = () => {
    if ($$('.item', form).length >= 200) {
      error.textContent = 'Up to 200 items per document.';
      return;
    }
    $('#items').insertAdjacentHTML('beforeend', itemRow());
    $('#items').lastElementChild.firstElementChild.focus();
  };
  $('#items').onclick = (e) => {
    const remove = e.target.closest('.remove');
    if (remove) {
      remove.closest('.item').remove();
      validate();
    }
  };
  $('#delete').onclick = () => {
    if ($('#confirmDelete')) return;
    const bar = document.createElement('div');
    bar.className = 'confirm';
    bar.id = 'confirmDelete';
    bar.innerHTML =
      '<b>Delete this file and its saved details?</b><button type="button" class="secondary slim">Cancel</button><button type="button" class="primary dangerFill slim">Delete</button>';
    $('.modalFoot').prepend(bar);
    $('button', bar).onclick = () => bar.remove();
    $('.dangerFill', bar).onclick = async () => {
      try {
        await api('documents/' + doc.id, { ...ctx.params(), version: doc.version }, 'DELETE');
        dialog.close();
        toast('Document deleted');
        await ctx.refresh();
      } catch (e) {
        bar.remove();
        error.textContent = e.message;
      }
    };
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const verify = e.submitter?.name === 'verify',
      data = fields();
    if (verify && issues(data).length) {
      $('#issues').scrollIntoView({ block: 'nearest' });
      return;
    }
    if (data.items.some((i) => !i.description)) {
      error.textContent = 'Enter a description for each item.';
      return;
    }
    try {
      await api('documents/' + doc.id, ctx.params(), 'PUT', {
        verify,
        fields: data,
        version: doc.version,
      });
      dialog.close();
      toast(verify ? 'Document verified' : 'Saved for review');
      await ctx.refresh();
    } catch (e) {
      error.textContent = e.message;
    }
  };
}
