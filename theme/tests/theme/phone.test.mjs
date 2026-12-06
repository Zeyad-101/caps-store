// Phone fields (assets/phone-core.js): Arabic digits, spaces and dashes accepted; Western digits stored.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidPhone, normalizePhone, phoneTag } from '../../assets/phone-core.js';

test('Arabic-Indic digits become Western digits', () => {
  assert.equal(normalizePhone('٠١٠١٢٣٤٥٦٧٨'), '01012345678');
});

test('Persian digits too', () => {
  assert.equal(normalizePhone('۰۱۰۱۲۳۴۵۶۷۸'), '01012345678');
});

test('spaces, dashes, dots and brackets are dropped', () => {
  assert.equal(normalizePhone('010 1234-5678'), '01012345678');
  assert.equal(normalizePhone('(010) 1234.5678'), '01012345678');
  assert.equal(normalizePhone('٠١٠ ١٢٣٤ – ٥٦٧٨'), '01012345678');
});

test('a leading + is kept, any other + is dropped', () => {
  assert.equal(normalizePhone(' +20 10 1234 5678 '), '+201012345678');
  assert.equal(normalizePhone('20+1012345678'), '201012345678');
});

test('valid: 10 to 15 digits with an optional +', () => {
  assert.ok(isValidPhone('01012345678'));
  assert.ok(isValidPhone('+201012345678'));
  assert.ok(!isValidPhone('123456789'));
  assert.ok(!isValidPhone('1234567890123456'));
  assert.ok(!isValidPhone(normalizePhone('---- ----')));
  assert.ok(!isValidPhone('0101234567a'));
});

test('phone tag has no +', () => {
  assert.equal(phoneTag('+201012345678'), 'phone-201012345678');
  assert.equal(phoneTag('01012345678'), 'phone-01012345678');
});
