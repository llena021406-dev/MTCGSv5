'use strict';

// Starting data, demo accounts and one-time upgrades. Runs once the records are loaded (after sign-in).
function prepareData() {
  seedData();
  migrateData();
  seedSchool();
  upgradeData();
  migratePasswords();
  try {
    ensureDailySnapshots();
  } catch (e) {
    console.error(e);
  } /* finished days are saved even if nobody opens the cash page */
}

// Init: the records load only after sign-in. A brand-new empty database is the exception: the server lets
// this first visit fill it with the starting data.
document.addEventListener('DOMContentLoaded', async () => {
  try {
    await DB.sync();
    prepareData();
  } catch (e) {
    if (e.status !== 401) {
      document.body.innerHTML =
        '<p style="padding:2rem;font:16px sans-serif">The portal cannot reach its database. Check that the portal server and MySQL are running, then reload this page.</p>';
      return;
    }
  }
  a11yPass();
  showScreen('login-screen');
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && document.getElementById('login-screen').classList.contains('active'))
    doLogin();
});