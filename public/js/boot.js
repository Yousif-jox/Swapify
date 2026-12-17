'use strict';

window.addEventListener('hashchange', () => { render(); });
window.addEventListener('DOMContentLoaded', async () => {
  if (App.token && !App.user) {
    try { await refreshMe(); } catch (e) { /* token invalid — render() sends to login */ }
  }
  render();
});
