// Bootstrap: open storage, render the shell, register the service worker.
// Screens will move to js/ui/ and content to js/data/ in later steps.
import { openDB } from './storage/db.js';

const app = document.getElementById('app');

async function boot() {
  try {
    await openDB();
    app.textContent = 'AESAStudy is ready.';
  } catch (err) {
    app.textContent = 'Storage is unavailable on this device: ' + err.message;
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js');
  }
}

boot();
