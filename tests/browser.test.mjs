import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { extract, predict } from '../browser/extract.js';

const { model, examples } = JSON.parse(readFileSync('dist/static/dataset.json', 'utf8'));
const fixtures = JSON.parse(readFileSync('benchmarks/receipts.json', 'utf8'));

test('the browser receives only the sample workspace', () => {
  assert.equal(examples.length, 65);
  assert.ok(examples.every((d) => d.source === 'Sample'));
});
test('browser parser matches labelled fields', () => {
  for (const { input, ...expected } of fixtures) {
    const fields = extract(input, model);
    for (const [key, v] of Object.entries(expected))
      assert.equal(fields[key], v, key + ' in ' + input);
  }
});
test('OCR border noise and category prediction', () => {
  const sample = extract('EE ——\n' + fixtures[0].input, model);
  assert.equal(sample.vendor, 'Paper Trail Stationery');
  assert.equal(sample.category, 'Office');
  assert.equal(sample.items.length, 3);
  assert.equal(predict('zzzz', model), 'Other');
  assert.equal(predict('taxi ride fare', model), 'Travel');
});
