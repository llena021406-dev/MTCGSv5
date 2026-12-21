'use strict';

/* Real-time refresh
       Any data change (this tab or another tab of this browser) redraws the open page without losing filters. */
const LIVE_PAGES = new Set([
  'dashboard',
  'collections',
  'receivables',
  'receipts',
  'soa',
  'vouchers',
  'discounts',
  'daily-cash',
  'aging',
  'audit',
  'multi-branch',
  'students',
  'teachers',
  'sections',
  'timetable',
  'requirements',
  'user-mgmt',
]);
let _liveTimer = null,
  _livePending = false,
  _lastNav = 0;
function onDataChange() {
  clearTimeout(_liveTimer);
  _liveTimer = setTimeout(liveRefresh, 250);
}
function liveRefresh(force) {
  if (!currentUser() || !currentPage) return;
  loadNotifications();
  updatePendingBadge();
  if (!force && Date.now() - _lastNav < 700) {
    clearTimeout(_liveTimer);
    _liveTimer = setTimeout(liveRefresh, 750 - (Date.now() - _lastNav));
    return;
  } /* page is still opening: retry right after */
  if (!LIVE_PAGES.has(currentPage)) return;
  if (currentPage === 'timetable' && _ttDraft) return; /* never wipe an unsaved preview */
  const a = document.activeElement;
  if (
    document.querySelector('.modal-overlay.open') ||
    (a && a.closest && a.closest('#main-content') && a.matches('input,select,textarea'))
  ) {
    _livePending = true;
    return;
  }
  _livePending = false;
  const keep = [
    ...document.querySelectorAll('#main-content input[id],#main-content select[id]'),
  ].map((el) => [el.id, el.value]);
  const y = window.scrollY;
  const fn = PAGES[currentPage];
  if (!fn) return;
  fn();
  keep.forEach(([id, v]) => {
    const el = document.getElementById(id);
    if (el && el.value !== v) {
      el.value = v;
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    }
  });
  window.scrollTo(0, y);
  a11yPass();
  stampLive();
}
function stampLive() {
  const p = document.getElementById('live-pill');
  if (p) {
    p.title = 'Updated ' + new Date().toLocaleTimeString('en-PH');
    p.classList.remove('pulse');
    void p.offsetWidth;
    p.classList.add('pulse');
  }
}
setInterval(async () => {
  if (document.hidden || !currentUser()) return;
  try {
    if (await DB.sync()) onDataChange();
  } catch (e) {}
}, 4000); /* changes made by other people or tabs */
document.addEventListener('focusout', () => {
  if (_livePending)
    setTimeout(() => {
      if (_livePending) liveRefresh(true);
    }, 400);
});
setInterval(() => {
  if (currentUser() && currentPage === 'dashboard') liveRefresh(true);
}, 30000);
