/* concept-d/nav.js — Navigation helper for Concept D
   Marks active nav link, sets player pill, injects online-players widget */
(function () {
  'use strict';

  /* ── Active nav link ── */
  const path = location.pathname;
  const page = path.split('/').pop() || 'index.html';
  document.querySelectorAll('.d-nav-link').forEach(a => {
    const href = a.getAttribute('href') || '';
    const hpage = href.split('/').pop();
    if (hpage === page || (page === '' && hpage === 'index.html')) {
      a.classList.add('active');
    }
  });

  /* ── Player portrait inline SVG ── */
  document.querySelectorAll('.d-player-portrait-inject').forEach(el => {
    el.innerHTML = buildPortraitSVG(28);
  });

  /* Portrait: faux photograph silhouette (CSS SVG) */
  function buildPortraitSVG(size) {
    const s = size;
    return `<svg width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" xmlns="http://www.w3.org/2000/svg">
      <circle cx="${s/2}" cy="${s/2}" r="${s/2}" fill="#b03a3a"/>
      <circle cx="${s/2}" cy="${s*0.38}" r="${s*0.22}" fill="rgba(255,255,255,0.85)"/>
      <ellipse cx="${s/2}" cy="${s*1.05}" rx="${s*0.36}" ry="${s*0.26}" fill="rgba(255,255,255,0.75)"/>
    </svg>`;
  }

  /* ── Current date in page eyebrows ── */
  const dateEls = document.querySelectorAll('.d-current-date');
  if (dateEls.length) {
    // Game date fixed to 11 January (session in progress)
    dateEls.forEach(el => { el.textContent = '11 January'; });
  }
})();
