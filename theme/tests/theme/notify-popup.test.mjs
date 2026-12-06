import { test } from 'node:test';
import assert from 'node:assert/strict';
import { notifyPopupStart, NOTIFY_SESSION_KEY } from '../../assets/notify-popup-core.js';

test('every new visit opens the full pop-up (closed or signed up last time makes no difference)', () => {
  assert.equal(notifyPopupStart({ sessionDone: false }), 'popup');
  assert.equal(notifyPopupStart({}), 'popup');
});

test('closed or signed up in this visit: no pop-up on refreshes or other pages (the hero pill still opens it)', () => {
  assert.equal(notifyPopupStart({ sessionDone: true }), 'manual');
  assert.equal(notifyPopupStart({ sessionDone: true, phone: true, showOnMobile: true }), 'manual');
});

test('"Open the pop-up on phones" off: phones open it only from the hero pill, computers still get the pop-up', () => {
  assert.equal(notifyPopupStart({ phone: true, showOnMobile: false }), 'manual');
  assert.equal(notifyPopupStart({ phone: false, showOnMobile: false }), 'popup');
  assert.equal(notifyPopupStart({ phone: true, showOnMobile: true }), 'popup');
});

test('the visit flag lives under one sessionStorage key', () => {
  assert.equal(NOTIFY_SESSION_KEY, 'demo-notify-popup-session');
});
