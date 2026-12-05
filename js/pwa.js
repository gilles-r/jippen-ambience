/* Jippen Ambience · offline + install (same model as Guitar Practice)
   Registers the service worker. When a new version has been downloaded, a bar offers
   "New version available — tap to reload". Checks for updates whenever the app comes back
   to the foreground. Service workers need http(s): opening the file directly skips this. */
(function () {
  'use strict';
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  const bar = document.getElementById('update-bar');
  let userAsked = false;

  navigator.serviceWorker.register('sw.js').then((reg) => {
    const offer = (w) => {
      if (!w || !navigator.serviceWorker.controller) return;    // first install: nothing to update
      bar.hidden = false;
      bar.onclick = () => {
        userAsked = true;
        bar.textContent = 'Updating…';
        w.postMessage('SKIP_WAITING');
      };
    };
    offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (w) w.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch((err) => console.warn('Service worker:', err));

  // Reload only when the user tapped the bar (the very first install also changes the controller).
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (userAsked) location.reload(); });
})();
