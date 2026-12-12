/* shared/chamber.js — 420-seat hemicycle SVG renderer for Lorsain Online */
(function (global) {
  'use strict';

  /* ── Row config: 8 arcs totalling exactly 420 seats ── */
  const ROWS = [
    { count: 30, factor: 0.30 },
    { count: 40, factor: 0.39 },
    { count: 50, factor: 0.49 },
    { count: 55, factor: 0.57 },
    { count: 60, factor: 0.65 },
    { count: 65, factor: 0.74 },
    { count: 70, factor: 0.83 },
    { count: 50, factor: 0.93 },
  ]; // 30+40+50+55+60+65+70+50 = 420

  /* ── Seating order: ideological left → right ── */
  const PARTY_ORDER = ['peoples', 'greens', 'labour', 'regional', 'civic', 'national'];

  /* Build a 420-element seat array in left-to-right hemicycle order */
  function buildSeatArray(partiesData) {
    const map = {};
    partiesData.forEach(p => { map[p.id] = p; });
    const seats = [];
    for (const pid of PARTY_ORDER) {
      const p = map[pid];
      if (!p) continue;
      for (let i = 0; i < (p.seats || 0); i++) {
        seats.push({ id: pid, color: p.color || '#aaa' });
      }
    }
    while (seats.length < 420) seats.push({ id: 'empty', color: '#cccccc' });
    return seats.slice(0, 420);
  }

  /**
   * Render hemicycle SVG into a container element.
   *
   * @param {string|Element} target   CSS selector or DOM element
   * @param {Array}  partiesData      Array of { id, color, seats }
   * @param {Object} options
   *   width      {number}  SVG width  (default 480)
   *   height     {number}  SVG height (default 268)
   *   dotR       {number}  seat circle radius (default 4.0)
   *   bgColor    {string}  SVG background fill (default 'transparent')
   *   floorColor {string}  Arc line colour (default 'rgba(128,128,128,0.18)')
   *   glowParty  {string}  Optional party id to highlight (adds outer glow ring)
   */
  function renderHemicycle(target, partiesData, options = {}) {
    const el = typeof target === 'string' ? document.querySelector(target) : target;
    if (!el) return;

    const {
      width      = 480,
      height     = 268,
      dotR       = 4.0,
      bgColor    = 'transparent',
      floorColor = 'rgba(128,128,128,0.18)',
      glowParty  = null,
    } = options;

    const seats    = buildSeatArray(partiesData);
    const cx       = width / 2;
    const cy       = height - 8;
    const maxR     = Math.min(width / 2 - 14, height - 18);

    const circles = [];

    /* Optionally draw a subtle floor arc */
    const outerR = ROWS[ROWS.length - 1].factor * maxR + dotR + 6;
    circles.push(
      `<path d="M ${(cx - outerR).toFixed(1)} ${cy} A ${outerR.toFixed(1)} ${outerR.toFixed(1)} 0 0 1 ${(cx + outerR).toFixed(1)} ${cy}" ` +
      `fill="none" stroke="${floorColor}" stroke-width="1.5"/>`
    );

    let idx = 0;
    for (let r = 0; r < ROWS.length; r++) {
      const { count, factor } = ROWS[r];
      const radius = factor * maxR;
      for (let i = 0; i < count; i++) {
        if (idx >= seats.length) break;
        const seat   = seats[idx++];
        const angle  = Math.PI * (1 - i / (count - 1));  // π → 0 (left → right)
        const x      = cx + radius * Math.cos(angle);
        const y      = cy - radius * Math.sin(angle);
        const isGlow = glowParty && seat.id === glowParty;

        if (isGlow) {
          circles.push(
            `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${(dotR + 2.5).toFixed(1)}" ` +
            `fill="${seat.color}" opacity="0.35"/>`
          );
        }
        circles.push(
          `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${dotR}" ` +
          `fill="${seat.id === 'empty' ? '#ddd' : seat.color}" ` +
          `opacity="${seat.id === 'empty' ? 0.25 : 1}"/>`
        );
      }
    }

    el.innerHTML =
      `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" ` +
      `xmlns="http://www.w3.org/2000/svg" style="display:block;max-width:100%;height:auto">` +
      `<rect width="${width}" height="${height}" fill="${bgColor}"/>` +
      circles.join('') +
      `</svg>`;
  }

  /**
   * Render a party-seat legend strip into a container.
   *
   * @param {string|Element} target
   * @param {Array}  partiesData  Array of { name, color, seats }
   * @param {Object} options
   *   style   {string}  'row' | 'grid' (default 'row')
   *   textColor {string} overrides text colour
   */
  function renderLegend(target, partiesData, options = {}) {
    const el = typeof target === 'string' ? document.querySelector(target) : target;
    if (!el) return;
    const { style: layoutStyle = 'row', textColor = 'inherit' } = options;

    const items = partiesData.map(p =>
      `<span class="ch-legend-item" style="display:inline-flex;align-items:center;gap:5px;` +
      `margin:3px 10px 3px 0;font-size:0.775rem;color:${textColor}">` +
      `<span style="width:9px;height:9px;border-radius:50%;background:${p.color};` +
      `display:inline-block;flex-shrink:0"></span>` +
      `<span>${p.name}&nbsp;<strong>${p.seats}</strong></span>` +
      `</span>`
    ).join('');

    el.innerHTML =
      `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:0">${items}</div>`;
  }

  /* ── Party summary bar (mini proportional bar) ── */
  function renderSeatBar(target, partiesData, options = {}) {
    const el = typeof target === 'string' ? document.querySelector(target) : target;
    if (!el) return;
    const { height: h = 8, totalSeats = 420 } = options;
    const segments = partiesData.map(p => {
      const pct = ((p.seats / totalSeats) * 100).toFixed(2);
      return `<div style="flex:0 0 ${pct}%;height:${h}px;background:${p.color};` +
             `title='${p.name}: ${p.seats}'"></div>`;
    }).join('');
    el.innerHTML =
      `<div style="display:flex;width:100%;border-radius:3px;overflow:hidden">${segments}</div>`;
  }

  /* Public API */
  global.Chamber = { renderHemicycle, renderLegend, renderSeatBar, buildSeatArray };

})(window);
