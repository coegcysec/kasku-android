  // ===== Carousel dashboard =====
  const carouselState = new WeakMap();
  let carouselSettleTimer = 0;
  const carouselMotionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function updateCarouselVisual(c) {
    let state = carouselState.get(c);
    if (!state) {
      state = { slides: Array.from(c.querySelectorAll('.carousel-slide')), step: 0 };
      carouselState.set(c, state);
    }
    const slides = state.slides;
    if (!slides.length) return;
    // Semua pembacaan layout sebelum penulisan style: hindari forced reflow per frame.
    if (!state.step) {
      state.step = (slides.length > 1 ? slides[1].offsetLeft - slides[0].offsetLeft : 0) || c.clientWidth || 1;
    }
    const pos = c.scrollLeft / state.step;
    const reduce = Boolean(carouselMotionQuery && carouselMotionQuery.matches);
    const effects = slides.map((slide, i) => {
      const p = Math.min(1, Math.abs(i - pos));
      return {
        slide,
        opacity: reduce ? '1' : (1 - p).toFixed(3),
        transform: reduce ? '' : `scale(${(1 - 0.05 * p).toFixed(4)})`
      };
    });
    effects.forEach(effect => {
      effect.slide.style.opacity = effect.opacity;
      effect.slide.style.transform = effect.transform;
    });
  }

  // Penulisan langsung di event scroll: rAF menambah latency satu frame.
  function applyCarouselVisual(c) {
    if (!c) return;
    c.classList.add('carousel-swiping');
    updateCarouselVisual(c);
    clearTimeout(carouselSettleTimer);
    carouselSettleTimer = setTimeout(() => {
      carouselSettleTimer = 0;
      c.classList.remove('carousel-swiping');
      const state = carouselState.get(c);
      (state ? state.slides : c.querySelectorAll('.carousel-slide')).forEach(slide => {
        slide.style.transform = '';
        slide.style.opacity = '';
      });
      // Cache step dibuang saat diam supaya perubahan ukuran layar terbaca di gesture berikutnya.
      carouselState.delete(c);
    }, 300);
  }

  // Promosi layer dilakukan sejak touchstart, bukan saat scroll pertama,
  // supaya tidak ada jeda kompositor di frame awal geseran.
  document.addEventListener('touchstart', event => {
    const c = event.target instanceof Element ? event.target.closest('#cardCarousel') : null;
    if (c) applyCarouselVisual(c);
  }, { passive: true });

  function updateCarouselDots() {
    const c = document.getElementById('cardCarousel');
    if (!c) return;
    applyCarouselVisual(c);
    const idx = Math.round(c.scrollLeft / c.clientWidth);
    document.querySelectorAll('#carouselDots .dot').forEach((d, i) => d.classList.toggle('active', i === idx));
  }

  // ===== Filter transaksi =====
  let txFilterType = 'expense';
  function setTxFilter(f) {
    txFilterType = f;
    document.querySelectorAll('#txTabs .tx-tab').forEach(b => {
      const active = b.dataset.f === f;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', active);
    });
    filterTransactions();
  }

  // ===== Filter laporan =====

// === Donut chart laporan (komponen bersama: Laporan & drill-down sub kategori) ===
const __donutStates = new WeakMap();
function renderReportDonut(config) {
  const {
    svgContainer,
    centerContainer,
    items,
    total,
    colors,
    ariaLabel,
    centerTotalText,
    resetKey,
    onSelect
  } = config || {};

  const W = 360, H = 300, cx = 180, cy = 150;
  const R_OUT = 72, RING = 24, R = R_OUT - RING / 2; // 60 (lubang tengah tetap 48)
  const C = 2 * Math.PI * R;
  // Konfigurasi label luar donut — ubah di sini bila perlu.
  const LABEL_MIN_PCT = 0;   // 0 = semua segmen diberi label luar (ubah bila perlu)
  const LABEL_MIN_GAP = 30;  // jarak vertikal minimal antar label di sisi yang sama
  const LABEL_MAX_W = 86;    // lebar maksimal teks nama (unit viewBox)
  const LABEL_FONT = '10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const MIN_ANGLE = 2 * Math.PI / 180;   // ~2deg
  const GAP_ANGLE = 1.5 * Math.PI / 180; // ~1.5deg antar irisan
  const OTHER_COLOR = '#94a3b8';
  const t = Number(total) > 0 ? Number(total) : 0;

  let chartItems = (items || []).filter(it => (Number(it.amount) || 0) > 0).map(it => ({
    name: String(it.name || ''),
    amount: Number(it.amount) || 0,
    _color: it.color || null
  }));
  if (chartItems.length > 6) {
    const top = chartItems.slice(0, 5);
    const rest = chartItems.slice(5).reduce((sum, it) => sum + it.amount, 0);
    chartItems = [...top, { name: 'Lainnya', amount: rest, _color: OTHER_COLOR }];
  }
  chartItems = chartItems.map((it, i) => ({
    name: it.name,
    amount: it.amount,
    color: it._color || (colors && colors[i % colors.length]) || OTHER_COLOR
  }));

  let st = __donutStates.get(svgContainer);
  if (!st || st.resetKey !== resetKey) {
    st = { resetKey, selected: -1 };
    __donutStates.set(svgContainer, st);
  }
  if (st.selected >= chartItems.length) st.selected = -1;

  const defaultCenter = centerTotalText || (typeof formatRp === 'function' ? formatRp(t) : String(t));
  function setCenterDefault() {
    if (!centerContainer) return;
    centerContainer.classList.remove('is-selected');
    centerContainer.innerHTML = `<span class="donut-center-label">Total</span><strong class="donut-center-value">${escapeHTML(defaultCenter)}</strong>`;
  }
  function setCenterSelected(idx) {
    if (!centerContainer) return;
    const it = chartItems[idx];
    if (!it) { setCenterDefault(); return; }
    const pct1 = t ? ((it.amount / t) * 100) : 0;
    const shortName = it.name.length > 18 ? it.name.slice(0, 17) + '…' : it.name;
    centerContainer.classList.add('is-selected');
    centerContainer.innerHTML = `<span class="donut-center-name">${escapeHTML(shortName)}</span><strong class="donut-center-value">${escapeHTML(formatRp(it.amount))}</strong><span class="donut-center-pct" style="color:${it.color}">${pct1.toFixed(1).replace('.', ',')}%</span>`;
  }

  // Bungkus nama label jadi beberapa baris agar muat penuh (tidak pernah dipotong).
  const labelMeasureCtx = (typeof document !== 'undefined')
    ? document.createElement('canvas').getContext('2d')
    : null;
  function wrapDonutLabel(text, maxWidth) {
    if (labelMeasureCtx) labelMeasureCtx.font = LABEL_FONT;
    const textWidth = s => labelMeasureCtx ? labelMeasureCtx.measureText(s).width : s.length * 5.4;
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    words.forEach(word => {
      const test = cur ? `${cur} ${word}` : word;
      if (textWidth(test) <= maxWidth || !cur) cur = test;
      else { lines.push(cur); cur = word; }
    });
    if (cur) lines.push(cur);
    const out = [];
    lines.forEach(line => {
      if (textWidth(line) <= maxWidth || line.length <= 1) { out.push(line); return; }
      // Kata tunggal yang lebih lebar dari kolom: pecah per karakter.
      let part = '';
      for (const ch of line) {
        if (part && textWidth(part + ch) > maxWidth) { out.push(part); part = ch; }
        else part += ch;
      }
      if (part) out.push(part);
    });
    return out.length ? out : [''];
  }

  function render() {
    let svg = `<svg viewBox="0 0 ${W} ${H}" class="donut-svg-interactive" role="img" aria-label="${escapeHTML(ariaLabel || 'Komposisi pengeluaran')}">`;
    if (!chartItems.length || t <= 0) {
      svg += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="var(--kasku-outline, #475569)" stroke-width="${RING}"/>`;
      svg += `<circle class="donut-bg" cx="${cx}" cy="${cy}" r="${R - RING/2 - 1}" fill="transparent"/>`;
      svg += `</svg>`;
      svgContainer.innerHTML = svg;
      setCenterDefault();
      return;
    }

    const n = chartItems.length;
    const raw = chartItems.map(it => (it.amount / t) * 2 * Math.PI);
    let angles = raw.slice();
    const mins = chartItems.map(it => ((it.amount / t) < 0.01 ? MIN_ANGLE : 0));
    const need = mins.map((m, i) => Math.max(0, m - angles[i]));
    const needSum = need.reduce((a,b)=>a+b,0);
    const reducible = angles.reduce((sum,a,i)=>sum+Math.max(0,a-mins[i]),0) || 1;
    angles = angles.map((a,i)=>Math.max(a, mins[i]) - needSum * Math.max(0,a-mins[i]) / reducible);
    const gapTotal = n > 1 ? GAP_ANGLE * n : 0;
    const gap = n > 1 ? GAP_ANGLE : 0;
    const sumA = angles.reduce((a,b)=>a+b,0) || 1;
    if (gapTotal > 0) {
      const scale = (2 * Math.PI - gapTotal) / sumA;
      angles = angles.map(a => a * scale);
    }

    let acc = -Math.PI / 2;
    const segs = chartItems.map((it, i) => {
      const a0 = acc + gap / 2;
      const a1 = acc + angles[i] - gap / 2;
      const mid = (a0 + a1) / 2;
      acc += angles[i];
      const segLen = Math.max(0, (a1 - a0) * R);
      const sel = st.selected === i;
      const dim = st.selected !== -1 && !sel;
      const bump = sel ? 5 : 0;
      return { ...it, i, a0, a1, mid, segLen, sel, dim, ox: Math.cos(mid)*bump, oy: Math.sin(mid)*bump, pct: (it.amount / t) * 100 };
    });

    segs.forEach(s => {
      const off = -(s.a0 + Math.PI / 2) * R;
      const op = s.dim ? 0.3 : 1;
      const aria = `${s.name}, ${s.pct.toFixed(1)}%, ${formatRp(s.amount)}`;
      svg += `<g class="donut-seg" data-i="${s.i}" role="button" tabindex="0" aria-label="${escapeHTML(aria)}" style="cursor:pointer">`;
      svg += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="transparent" stroke-width="${RING + 18}" stroke-dasharray="${s.segLen.toFixed(2)} ${(C - s.segLen).toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}" transform="translate(${s.ox.toFixed(2)} ${s.oy.toFixed(2)})" pointer-events="stroke"/>`;
      svg += `<circle cx="${(cx + s.ox).toFixed(2)}" cy="${(cy + s.oy).toFixed(2)}" r="${R}" fill="none" stroke="${s.color}" stroke-width="${RING}" stroke-dasharray="${s.segLen.toFixed(2)} ${(C - s.segLen).toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}" transform="rotate(-90 ${(cx + s.ox).toFixed(2)} ${(cy + s.oy).toFixed(2)})" opacity="${op}" pointer-events="none"/>`;
      svg += `</g>`;
    });

    // Label luar hanya untuk segmen yang cukup besar (selain itu tanpa label).
    const labelData = segs
      .filter(s => s.pct >= LABEL_MIN_PCT)
      .map(s => {
        const x0 = cx + Math.cos(s.mid) * R_OUT;          // tepi luar irisan
        const y0 = cy + Math.sin(s.mid) * R_OUT;
        const x1 = cx + Math.cos(s.mid) * (R_OUT + 8);    // keluar radial ~8px
        const y1 = cy + Math.sin(s.mid) * (R_OUT + 8);
        const side = Math.cos(s.mid) >= 0 ? 'right' : 'left';
        const lines = wrapDonutLabel(s.name, LABEL_MAX_W); // nama LENGKAP, boleh >1 baris
        const h = lines.length * 12 + 14;                  // tinggi blok: baris nama + persen
        const lineX = side === 'right' ? (cx + R_OUT + 12) : (cx - R_OUT - 12);
        return { ...s, x0, y0, x1, y1, anchorY: y1, ly: y1, side, lines, h, lineX };
      });

    // Atur posisi vertikal label per sisi: tetap urut atas-bawah, jaga jarak minimal.
    function relax(side) {
      const list = labelData.filter(l => l.side === side).sort((a, b) => a.anchorY - b.anchorY);
      const top = 16, bot = H - 16;
      if (!list.length) return;
      // Mulai sedekat mungkin dengan jangkar segmen (garis tetap pendek).
      list.forEach(l => { l.ly = Math.min(bot, Math.max(top, l.anchorY)); });
      for (let pass = 0; pass < 8; pass++) {
        for (let i = 1; i < list.length; i++) {
          const need = Math.max(LABEL_MIN_GAP, (list[i - 1].h + list[i].h) / 2 + 4);
          if (list[i].ly - list[i - 1].ly < need) list[i].ly = list[i - 1].ly + need;
        }
        if (list[list.length - 1].ly > bot) list[list.length - 1].ly = bot;
        for (let i = list.length - 2; i >= 0; i--) {
          const need = Math.max(LABEL_MIN_GAP, (list[i].h + list[i + 1].h) / 2 + 4);
          if (list[i + 1].ly - list[i].ly < need) list[i].ly = list[i + 1].ly - need;
        }
        if (list[0].ly < top) list[0].ly = top;
      }
    }
    relax('left'); relax('right');

    // Rute garis label tanpa persilangan: batang vertikal bertingkat.
    // Sisi kiri: makin ke bawah batang makin dekat donat (kanan: kebalikannya),
    // jadi garis tidak saling memotong walau baris label bergeser dari jangkarnya.
    ['left', 'right'].forEach(side => {
      const list = labelData.filter(l => l.side === side).sort((a, b) => a.ly - b.ly);
      const n = list.length;
      if (!n) return;
      const edge = side === 'left' ? (cx - R_OUT - 12) : (cx + R_OUT + 12);
      // Batang tidak boleh masuk cincin donat (x <= cx-R_OUT / x >= cx+R_OUT)
      // maupun melewati titik radial label lain.
      const limit = side === 'left'
        ? Math.min(Math.min(...list.map(l => l.x1)) - 2, cx - R_OUT - 2)
        : Math.max(Math.max(...list.map(l => l.x1)) + 2, cx + R_OUT + 2);
      const room = Math.max(0, Math.abs(limit - edge));
      const step = n > 1 ? room / (n - 1) : 0;
      list.forEach((l, i) => {
        l.trunkX = edge + (side === 'left' ? 1 : -1) * step * i;
      });
    });

    const ordered = [
      ...labelData.filter(l => l.side === 'left').sort((a, b) => a.ly - b.ly),
      ...labelData.filter(l => l.side === 'right').sort((a, b) => a.ly - b.ly)
    ];
    ordered.forEach(l => {
      const isRight = l.side === 'right';
      const textX = l.lineX + (isRight ? 5 : -5);
      const op = (st.selected !== -1 && st.selected !== l.i) ? 0.3 : 1;
      const aria = `${l.name}, ${l.pct.toFixed(1)}%, ${formatRp(l.amount)}`;
      svg += `<g class="donut-label" data-i="${l.i}" role="button" tabindex="0" aria-label="${escapeHTML(aria)}" style="cursor:pointer" opacity="${op}">`;
      // tepi irisan -> radial keluar -> siku ke batang -> turun/naik ke baris label -> teks
      svg += `<polyline points="${l.x0.toFixed(1)},${l.y0.toFixed(1)} ${l.x1.toFixed(1)},${l.y1.toFixed(1)} ${l.trunkX.toFixed(1)},${l.y1.toFixed(1)} ${l.trunkX.toFixed(1)},${l.ly.toFixed(1)} ${textX.toFixed(1)},${l.ly.toFixed(1)}" fill="none" stroke="${l.color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`;
      const blockTop = l.ly - l.h / 2;
      l.lines.forEach((line, k) => {
        svg += `<text x="${textX.toFixed(1)}" y="${(blockTop + 10 + k * 12).toFixed(1)}" text-anchor="${isRight ? 'start' : 'end'}" font-size="10" font-weight="400" fill="var(--nt-sub, #64748b)">${escapeHTML(line)}</text>`;
      });
      const pctY = blockTop + 10 + l.lines.length * 12 + 2;
      svg += `<text x="${textX.toFixed(1)}" y="${pctY.toFixed(1)}" text-anchor="${isRight ? 'start' : 'end'}" font-size="10" font-weight="700" fill="${l.color}">${Math.round(l.pct)}%</text>`;
      svg += `<rect x="${(isRight ? l.lineX : 0).toFixed(1)}" y="${(blockTop - 2).toFixed(1)}" width="${(isRight ? (W - l.lineX) : l.lineX).toFixed(1)}" height="${(l.h + 4).toFixed(1)}" rx="4" fill="transparent"/>`;
      svg += `</g>`;
    });

    svg += `<circle class="donut-bg" cx="${cx}" cy="${cy}" r="${R - RING/2 - 2}" fill="transparent"/>`;
    svg += `</svg>`;
    svgContainer.innerHTML = svg;

    svgContainer.onclick = (e) => {
      const seg = e.target.closest('[data-i]');
      if (seg) {
        const idx = parseInt(seg.getAttribute('data-i'), 10);
        st.selected = (st.selected === idx) ? -1 : idx;
      } else {
        st.selected = -1;
      }
      render();
      if (st.selected >= 0) setCenterSelected(st.selected); else setCenterDefault();
      if (typeof onSelect === 'function') onSelect(st.selected, chartItems);
    };
    svgContainer.onkeydown = (e) => {
      const seg = e.target.closest('[data-i]');
      if (!seg) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); seg.click(); }
    };

    if (st.selected >= 0) setCenterSelected(st.selected); else setCenterDefault();
    if (typeof onSelect === 'function') onSelect(st.selected, chartItems);
  }

  render();
}

