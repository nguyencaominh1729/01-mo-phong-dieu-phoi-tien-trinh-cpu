// Ultra-Smooth 60fps Ambient Silicon Aurora & PCB Trace Background (v6)
// Pre-baked offscreen base + glow sprite stamps (zero per-frame gradient churn or GC)
// Adaptive Light ("Porcelain Sapphire") & Dark ("Obsidian Silicon") palettes.
(function () {
  'use strict';

  function createGlowSprite(r, g, b, maxAlpha) {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const gctx = c.getContext('2d');
    const half = size / 2;
    const grad = gctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${maxAlpha})`);
    grad.addColorStop(0.38, `rgba(${r}, ${g}, ${b}, ${(maxAlpha * 0.42).toFixed(4)})`);
    grad.addColorStop(0.72, `rgba(${r}, ${g}, ${b}, ${(maxAlpha * 0.09).toFixed(4)})`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, size, size);
    return c;
  }

  function initAmbientBackground() {
    const canvas = document.getElementById('ambient-bg');
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = null;
    let cachedDark = null;
    let baseLayer = null;
    let glowSprites = [];
    let traces = [];
    let packets = [];
    let motes = [];
    const startTime = performance.now();

    const LIGHT_THEME = {
      bg: ['#e9effb', '#f4f7fc', '#e7f4f1'],
      gridDot: 'rgba(15, 23, 42, 0.055)',
      traceStroke: 'rgba(29, 78, 216, 0.09)',
      traceVia: 'rgba(15, 23, 42, 0.12)',
      orbs: [
        [37, 99, 235, 0.16],   // Sapphire Blue
        [5, 150, 105, 0.15],   // Studio Emerald
        [14, 165, 233, 0.13],  // Sky Cyan
        [217, 119, 6, 0.10]    // Warm Amber
      ],
      packetColors: [
        { head: '#1d4ed8', glow: 'rgba(37, 99, 235, 0.42)', trail: 'rgba(37, 99, 235, 0.24)' },
        { head: '#047857', glow: 'rgba(5, 150, 105, 0.40)', trail: 'rgba(5, 150, 105, 0.24)' },
        { head: '#b4470b', glow: 'rgba(180, 71, 11, 0.34)', trail: 'rgba(180, 71, 11, 0.20)' }
      ],
      mote: 'rgba(29, 78, 216, 0.16)'
    };

    const DARK_THEME = {
      bg: ['#050914', '#0a1224', '#071421'],
      gridDot: 'rgba(148, 163, 184, 0.085)',
      traceStroke: 'rgba(96, 165, 250, 0.13)',
      traceVia: 'rgba(148, 163, 184, 0.24)',
      orbs: [
        [59, 130, 246, 0.27],  // Electric Cobalt
        [16, 185, 129, 0.24],  // Emerald Pulse
        [56, 189, 248, 0.19],  // Arctic Cyan
        [245, 158, 11, 0.14]   // Warm Gold
      ],
      packetColors: [
        { head: '#93c5fd', glow: 'rgba(96, 165, 250, 0.55)', trail: 'rgba(59, 130, 246, 0.35)' },
        { head: '#6ee7b7', glow: 'rgba(52, 211, 153, 0.55)', trail: 'rgba(16, 185, 129, 0.34)' },
        { head: '#fdba74', glow: 'rgba(251, 146, 60, 0.48)', trail: 'rgba(249, 115, 22, 0.28)' }
      ],
      mote: 'rgba(148, 163, 184, 0.24)'
    };

    const orbSpecs = [
      { bx: 0.12, by: 0.15, scale: 0.92, ax: 0.08, ay: 0.07, sx: 0.15, sy: 0.11, phase: 0.0 },
      { bx: 0.88, by: 0.18, scale: 0.86, ax: 0.09, ay: 0.08, sx: 0.12, sy: 0.16, phase: 1.7 },
      { bx: 0.50, by: 0.88, scale: 0.96, ax: 0.10, ay: 0.06, sx: 0.11, sy: 0.13, phase: 3.3 },
      { bx: 0.86, by: 0.82, scale: 0.72, ax: 0.07, ay: 0.08, sx: 0.14, sy: 0.10, phase: 4.9 }
    ];

    function isDarkTheme() {
      return document.documentElement.dataset.theme === 'dark';
    }

    // Build clean architectural 45-degree PCB circuit bus traces around the perimeter
    function buildCircuitGeometry(w, h) {
      const rawPaths = [
        // Top-left bus feeding inward
        [[0.0, 0.09], [0.11, 0.09], [0.15, 0.14], [0.27, 0.14]],
        [[0.0, 0.13], [0.08, 0.13], [0.13, 0.19], [0.22, 0.19]],
        // Left vertical channel
        [[0.025, 0.26], [0.025, 0.52], [0.06, 0.57], [0.06, 0.78]],
        [[0.045, 0.34], [0.045, 0.49], [0.085, 0.54], [0.085, 0.69]],
        // Bottom-left corner bus
        [[0.0, 0.86], [0.12, 0.86], [0.17, 0.81], [0.32, 0.81]],
        [[0.0, 0.92], [0.18, 0.92], [0.23, 0.87], [0.39, 0.87]],
        // Top-right bus feeding inward
        [[1.0, 0.08], [0.88, 0.08], [0.83, 0.13], [0.71, 0.13]],
        [[1.0, 0.12], [0.91, 0.12], [0.86, 0.18], [0.76, 0.18]],
        // Right vertical channel
        [[0.975, 0.24], [0.975, 0.50], [0.94, 0.55], [0.94, 0.77]],
        [[0.955, 0.32], [0.955, 0.47], [0.915, 0.52], [0.915, 0.68]],
        // Bottom-right corner bus
        [[1.0, 0.85], [0.87, 0.85], [0.82, 0.80], [0.66, 0.80]],
        [[1.0, 0.91], [0.81, 0.91], [0.76, 0.86], [0.60, 0.86]]
      ];

      traces = rawPaths.map((pts) => {
        const coords = pts.map(([px, py]) => ({ x: px * w, y: py * h }));
        const segLens = [];
        let totalLen = 0;
        for (let i = 0; i < coords.length - 1; i++) {
          const dx = coords[i + 1].x - coords[i].x;
          const dy = coords[i + 1].y - coords[i].y;
          const len = Math.hypot(dx, dy);
          segLens.push(len);
          totalLen += len;
        }
        return { coords, segLens, totalLen };
      });

      packets = traces.map((tr, idx) => ({
        traceIdx: idx,
        offset: (idx * 0.19) % 1,
        speed: 0.065 + (idx % 4) * 0.022,
        colorIdx: idx % 3,
        tailFrac: 0.18 + (idx % 3) * 0.04,
        reverse: idx % 2 === 1
      }));

      motes = [];
      for (let i = 0; i < 20; i++) {
        motes.push({
          x: ((i * 67 + 13) % 100) / 100,
          y: ((i * 43 + 7) % 100) / 100,
          vx: (i % 2 === 0 ? 1 : -1) * (0.0022 + (i % 5) * 0.0007),
          vy: -(0.0018 + (i % 4) * 0.0006),
          r: 1.3 + (i % 3) * 0.65,
          phase: i * 0.8
        });
      }
    }

    function sampleTrace(trace, u) {
      const dist = Math.max(0, Math.min(1, u)) * trace.totalLen;
      let acc = 0;
      for (let i = 0; i < trace.segLens.length; i++) {
        const seg = trace.segLens[i];
        if (acc + seg >= dist || i === trace.segLens.length - 1) {
          const frac = seg > 0 ? (dist - acc) / seg : 0;
          const a = trace.coords[i];
          const b = trace.coords[i + 1];
          return {
            x: a.x + (b.x - a.x) * frac,
            y: a.y + (b.y - a.y) * frac
          };
        }
        acc += seg;
      }
      return trace.coords[0];
    }

    // Pre-render static base (background gradient + calibrated silicon dot-grid + PCB traces)
    function rebuildCaches() {
      const dark = isDarkTheme();
      cachedDark = dark;
      const pal = dark ? DARK_THEME : LIGHT_THEME;

      glowSprites = pal.orbs.map(([r, g, b, a]) => createGlowSprite(r, g, b, a));

      if (!baseLayer) baseLayer = document.createElement('canvas');
      baseLayer.width = Math.max(1, Math.round(width * dpr));
      baseLayer.height = Math.max(1, Math.round(height * dpr));
      const bctx = baseLayer.getContext('2d', { alpha: false });
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Studio atmospheric gradient
      const bgGrad = bctx.createLinearGradient(0, 0, width, height);
      bgGrad.addColorStop(0, pal.bg[0]);
      bgGrad.addColorStop(0.5, pal.bg[1]);
      bgGrad.addColorStop(1, pal.bg[2]);
      bctx.fillStyle = bgGrad;
      bctx.fillRect(0, 0, width, height);

      // 2. Calibrated silicon wafer micro-dot grid (drawn ONCE!)
      bctx.fillStyle = pal.gridDot;
      const step = 30;
      for (let gx = 15; gx < width; gx += step) {
        for (let gy = 15; gy < height; gy += step) {
          bctx.fillRect(gx, gy, 1.3, 1.3);
        }
      }

      // 3. Static PCB copper/silicon trace pathways + solder vias
      bctx.strokeStyle = pal.traceStroke;
      bctx.lineWidth = 1.25;
      bctx.lineCap = 'round';
      bctx.lineJoin = 'round';
      for (let i = 0; i < traces.length; i++) {
        const c = traces[i].coords;
        bctx.beginPath();
        bctx.moveTo(c[0].x, c[0].y);
        for (let j = 1; j < c.length; j++) bctx.lineTo(c[j].x, c[j].y);
        bctx.stroke();

        // Solder pad via at endpoint
        const end = c[c.length - 1];
        bctx.beginPath();
        bctx.arc(end.x, end.y, 3.2, 0, Math.PI * 2);
        bctx.strokeStyle = pal.traceVia;
        bctx.stroke();
        bctx.strokeStyle = pal.traceStroke;
      }
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildCircuitGeometry(width, height);
      rebuildCaches();
    }

    function drawFrame(now) {
      const dark = isDarkTheme();
      if (dark !== cachedDark) rebuildCaches();

      const t = (now - startTime) * 0.001;
      const pal = dark ? DARK_THEME : LIGHT_THEME;

      // 1. Blit pre-baked studio base + dot grid + PCB traces in ONE GPU call!
      ctx.drawImage(baseLayer, 0, 0, width, height);

      // 2. Blit 4 smooth orbiting aurora glow sprites via fast drawImage
      const maxDim = Math.max(width, height);
      for (let i = 0; i < orbSpecs.length; i++) {
        const o = orbSpecs[i];
        const cx = (o.bx + Math.sin(t * o.sx + o.phase) * o.ax) * width;
        const cy = (o.by + Math.cos(t * o.sy + o.phase) * o.ay) * height;
        const dim = o.scale * maxDim;
        ctx.drawImage(glowSprites[i], cx - dim * 0.5, cy - dim * 0.5, dim, dim);
      }

      // 3. Glide glowing CPU instruction pulses along the PCB traces
      for (let i = 0; i < packets.length; i++) {
        const p = packets[i];
        const tr = traces[p.traceIdx];
        const col = pal.packetColors[p.colorIdx];
        let u = (p.offset + t * p.speed) % 1.35;
        if (u > 1.05) continue; // natural breathing pause between pulses
        if (p.reverse) u = 1 - Math.min(1, u);

        const tailU = p.reverse ? Math.min(1, u + p.tailFrac) : Math.max(0, u - p.tailFrac);
        const steps = 6;
        ctx.strokeStyle = col.trail;
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let s = 0; s <= steps; s++) {
          const su = tailU + ((u - tailU) * s) / steps;
          const pt = sampleTrace(tr, su);
          if (s === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();

        const head = sampleTrace(tr, u);
        ctx.fillStyle = col.glow;
        ctx.beginPath();
        ctx.arc(head.x, head.y, 5.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = col.head;
        ctx.beginPath();
        ctx.arc(head.x, head.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Subtle drifting depth motes
      ctx.fillStyle = pal.mote;
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        let mx = (m.x + t * m.vx) % 1;
        let my = (m.y + t * m.vy) % 1;
        if (mx < 0) mx += 1;
        if (my < 0) my += 1;
        ctx.beginPath();
        ctx.arc(mx * width, my * height, m.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!document.hidden) {
        rafId = requestAnimationFrame(drawFrame);
      }
    }

    function start() {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(drawFrame);
    }

    resize();
    start();

    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) start();
      else if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAmbientBackground);
  } else {
    initAmbientBackground();
  }
})();
