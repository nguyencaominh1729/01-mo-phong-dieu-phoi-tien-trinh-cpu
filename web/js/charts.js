// Interactive Animated SVG Chart Suite for CPU Scheduling Presentation (v5)
// Studio-grade crisp Gantt (machined gradients, arrival pins, waiting spans,
// event-stepping, speed control, 60fps in-place playback) & interactive Charts 2-5.
(function (root) {
  'use strict';

  const PROCESS_PALETTE = [
    { fill: '#2563EB', top: '#3B82F6', bottom: '#1D4ED8', text: '#FFFFFF' }, // Cobalt Blue
    { fill: '#059669', top: '#10B981', bottom: '#047857', text: '#FFFFFF' }, // Studio Emerald
    { fill: '#C2410C', top: '#EA580C', bottom: '#9A3412', text: '#FFFFFF' }, // Terracotta Amber
    { fill: '#6D28D9', top: '#8B5CF6', bottom: '#5B21B6', text: '#FFFFFF' }, // Deep Indigo Plum
    { fill: '#0891B2', top: '#06B6D4', bottom: '#0E7490', text: '#FFFFFF' }, // Deep Cerulean
    { fill: '#BE185D', top: '#EC4899', bottom: '#9D174D', text: '#FFFFFF' }, // Crimson Berry
    { fill: '#B45309', top: '#D97706', bottom: '#92400E', text: '#FFFFFF' }, // Burnished Ochre
    { fill: '#4D7C0F', top: '#65A30D', bottom: '#3F6212', text: '#FFFFFF' }, // Moss Olive
    { fill: '#475569', top: '#64748B', bottom: '#334155', text: '#FFFFFF' }, // Carbon Slate
    { fill: '#9A3412', top: '#C2410C', bottom: '#7C2D12', text: '#FFFFFF' }, // Burnt Sienna
    { fill: '#0F766E', top: '#14B8A6', bottom: '#115E59', text: '#FFFFFF' }, // Deep Pine
    { fill: '#7C2D12', top: '#9A3412', bottom: '#5B1F0B', text: '#FFFFFF' }  // Espresso Umber
  ];

  let ganttRenderSeq = 0;
  const mqResultCache = new WeakMap();

  function getCachedMultiQuantum(Scheduler, processes, qList) {
    let byQ = mqResultCache.get(processes);
    if (!byQ) {
      byQ = new Map();
      mqResultCache.set(processes, byQ);
    }
    const key = qList.join(',');
    let cached = byQ.get(key);
    if (!cached) {
      cached = Scheduler.runMultiQuantum(processes, qList);
      byQ.set(key, cached);
    }
    return cached;
  }

  // Semantic CSS variables so charts adapt instantaneously between Light & Dark themes
  const ALGO_COLORS = {
    fcfs: 'var(--fcfs)',
    rr: 'var(--rr)',
    rrhrrn: 'var(--imp)'
  };

  function getProcessColor(inputIndex, uid) {
    if (inputIndex < 0) {
      return {
        fill: uid ? `url(#${uid}-idle)` : 'url(#idle-hatch)',
        solid: 'var(--svg-idle-bg)',
        text: 'var(--ink-secondary)'
      };
    }
    const idx = inputIndex % PROCESS_PALETTE.length;
    const p = PROCESS_PALETTE[idx];
    return {
      fill: uid ? `url(#${uid}-p${idx})` : p.fill,
      solid: p.fill,
      text: p.text
    };
  }

  function escHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtNum(val, decimals) {
    if (val === null || val === undefined || Number.isNaN(val)) return '—';
    const d = decimals === undefined ? 3 : decimals;
    const rounded = Number(val).toFixed(d);
    return rounded.replace(/\.000$/, '.00').replace(/(\.\d*[1-9])0+$/, '$1').replace(/\.0$/, '');
  }

  function fmtFixed(val, d) {
    return Number(val).toFixed(d === undefined ? 3 : d);
  }

  function computeNiceStep(span, targetTicks) {
    if (span <= 0) return 1;
    const raw = span / Math.max(2, targetTicks);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    let step = mag;
    if (norm <= 1.2) step = 1 * mag;
    else if (norm <= 2.5) step = 2 * mag;
    else if (norm <= 5.5) step = 5 * mag;
    else step = 10 * mag;
    return Math.max(1, Math.round(step));
  }

  function findActiveSliceAt(gantt, t) {
    if (!gantt.length) return null;
    const makespan = gantt[gantt.length - 1].end;
    if (t >= makespan) return gantt[gantt.length - 1];
    let lo = 0;
    let hi = gantt.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const s = gantt[mid];
      if (t < s.start) hi = mid - 1;
      else if (t >= s.end) lo = mid + 1;
      else return s;
    }
    return null;
  }

  function collectEventTimes(sim) {
    const set = new Set([0]);
    [sim.fcfs.gantt, sim.rr.gantt, sim.rrhrrn.gantt].forEach((list) => {
      for (let i = 0; i < list.length; i++) {
        set.add(list[i].start);
        set.add(list[i].end);
      }
    });
    return Array.from(set).sort((a, b) => a - b);
  }

  function buildSelectedPidSummaryHtml(sim, pid) {
    const mF = sim.fcfs.metrics.find((m) => m.pid === pid);
    const mR = sim.rr.metrics.find((m) => m.pid === pid);
    const mI = sim.rrhrrn.metrics.find((m) => m.pid === pid);
    if (!mF || !mR || !mI) return '';

    const minWT = Math.min(mF.waiting, mR.waiting, mI.waiting);
    const item = (cls, label, m) => {
      const win = m.waiting === minWT && (mF.waiting !== mR.waiting || mR.waiting !== mI.waiting);
      return `<span class="pid-cmp-pill ${cls}${win ? ' is-win' : ''}">
        <em>${label}</em>
        <code>${m.firstRun}→${m.completion}</code>
        <span>WT <strong>${m.waiting}</strong> · RT <strong>${m.response}</strong></span>
      </span>`;
    };

    return `
      <div class="gantt-pid-compare">
        <span class="pid-cmp-head">
          <strong>${escHtml(pid)}</strong>
          <code>A=${mF.arrival}</code>
          <code>B=${mF.burst}</code>
        </span>
        <div class="pid-cmp-tracks">
          ${item('is-fcfs', 'FCFS', mF)}
          ${item('is-rr', 'RR', mR)}
          ${item('is-imp', 'RR-HRRN', mI)}
        </div>
      </div>
    `;
  }

  // ============================================================================
  // IN-PLACE 60FPS PLAYBACK SYNCHRONIZER (Never destroys DOM / Pause button!)
  // ============================================================================
  function syncGanttPlayback(container, sim, view) {
    if (!container || !view) return;
    const makespan = view.makespan;
    const viewStart = Math.max(0, Math.min(makespan - view.span, view.start));
    const viewEnd = Math.min(makespan, viewStart + view.span);
    const viewSpan = Math.max(1, viewEnd - viewStart);
    const padL = 12;
    const plotW = 896;
    const xOf = (t) => padL + ((t - viewStart) / viewSpan) * plotW;

    const playTime = view.playTime;

    // 1. Update Play/Pause, Reset, & Speed button states IN PLACE
    const playBtn = container.querySelector('[data-action="toggle-play"]');
    if (playBtn) {
      playBtn.textContent = view.playing ? '❚❚ Tạm dừng' : '▶ Mô phỏng';
      playBtn.classList.toggle('is-playing', Boolean(view.playing));
      playBtn.setAttribute('aria-label', view.playing ? 'Tạm dừng mô phỏng' : 'Chạy mô phỏng theo thời gian');
    }
    const resetBtn = container.querySelector('[data-action="reset-play"]');
    if (resetBtn) {
      resetBtn.disabled = playTime === null;
    }
    const activeSpeed = view.speed || 1;
    container.querySelectorAll('[data-action="set-speed"]').forEach((btn) => {
      const sp = Number(btn.dataset.speed);
      const isAct = Math.abs(sp - activeSpeed) < 1e-6;
      btn.classList.toggle('is-active', isAct);
      btn.setAttribute('aria-pressed', String(isAct));
    });

    // 2. Update range scrubber IN PLACE
    const scrubber = container.querySelector('[data-action="scrub"]');
    if (scrubber) {
      scrubber.value = String(playTime === null ? makespan : Math.round(playTime * 10) / 10);
    }

    // 3. Update SVG playhead lines, floating time badge & future-reveal veils IN PLACE
    const veils = container.querySelectorAll('.gantt-future-veil');
    const lines = container.querySelectorAll('.gantt-playhead-line');
    const phTag = container.querySelector('.gantt-playhead-tag');
    const phText = container.querySelector('.gantt-playhead-tag-txt');
    const firstTrackSvg = container.querySelector('.gantt-track-card .gantt-svg');
    const topPinBadges = firstTrackSvg ? firstTrackSvg.querySelectorAll('.gantt-pin-badge') : [];

    if (playTime === null) {
      veils.forEach((v) => v.setAttribute('width', '0'));
      lines.forEach((l) => l.setAttribute('opacity', '0'));
      if (phTag) phTag.setAttribute('opacity', '0');
      topPinBadges.forEach((b) => b.setAttribute('opacity', '1'));
    } else {
      const clampedT = Math.max(viewStart, Math.min(viewEnd, playTime));
      const px = xOf(clampedT);
      const veilW = Math.max(0, (padL + plotW) - px);
      veils.forEach((v) => {
        v.setAttribute('x', px.toFixed(2));
        v.setAttribute('width', veilW.toFixed(2));
      });
      const visible = playTime >= viewStart && playTime <= viewEnd;
      lines.forEach((l) => {
        l.setAttribute('x1', px.toFixed(2));
        l.setAttribute('x2', px.toFixed(2));
        l.setAttribute('opacity', visible ? '1' : '0');
      });
      if (phTag) {
        const tDisplay = makespan <= 30 && Math.abs(playTime - Math.round(playTime)) > 0.05
          ? playTime.toFixed(1)
          : String(Math.min(makespan, Math.max(0, Math.round(playTime))));
        const tagX = Math.max(padL + 26, Math.min(padL + plotW - 26, px));
        phTag.setAttribute('transform', `translate(${tagX.toFixed(2)}, 0)`);
        phTag.setAttribute('opacity', visible ? '1' : '0');
        if (phText) phText.textContent = `t=${tDisplay}`;
        topPinBadges.forEach((b) => {
          const bx = Number(b.getAttribute('x')) || 0;
          b.setAttribute('opacity', visible && Math.abs(bx - tagX) < 52 ? '0' : '1');
        });
      }
    }

    // 4. Update live status readout IN PLACE
    const readout = container.querySelector('[data-live-readout]');
    if (readout) {
      if (playTime === null) {
        readout.hidden = true;
      } else {
        readout.hidden = false;
        const tInt = Math.min(makespan, Math.max(0, Math.floor(playTime)));
        const sF = findActiveSliceAt(sim.fcfs.gantt, tInt);
        const sR = findActiveSliceAt(sim.rr.gantt, tInt);
        const sI = findActiveSliceAt(sim.rrhrrn.gantt, tInt);
        const fmtS = (s) => {
          if (!s) return '—';
          if (s.processIndex < 0) return '[IDLE]';
          const extra = s.responseRatio !== undefined ? ` (R=${s.responseRatio.toFixed(2)})` : '';
          return `${s.label}${extra}`;
        };
        const clk = readout.querySelector('[data-ro="clock"]');
        const rF = readout.querySelector('[data-ro="fcfs"]');
        const rR = readout.querySelector('[data-ro="rr"]');
        const rI = readout.querySelector('[data-ro="imp"]');
        if (clk) clk.textContent = `t = ${tInt} / ${makespan}`;
        if (rF) rF.textContent = fmtS(sF);
        if (rR) rR.textContent = fmtS(sR);
        if (rI) rI.textContent = fmtS(sI);
      }
    }
  }

  // ============================================================================
  // CHART 0: STUDIO-GRADE MULTI-TRACK INTERACTIVE GANTT CHART
  // ============================================================================
  function renderGanttChart(container, sim, state, callbacks, opts) {
    const animateEntrance = !(opts && opts.skipInnerAnim);
    const makespan = Math.max(sim.fcfs.makespan, sim.rr.makespan, sim.rrhrrn.makespan, 1);
    const totalSlices = sim.rr.gantt.length;
    const isLarge = makespan > 160 || totalSlices > 90;

    const defaultSpan = isLarge ? Math.min(makespan, Math.max(80, Math.round(makespan * 0.08))) : makespan;
    if (!state.ganttView || state.ganttView.makespan !== makespan) {
      state.ganttView = {
        makespan,
        start: 0,
        span: defaultSpan,
        playTime: null,
        playing: false,
        speed: (state.ganttView && state.ganttView.speed) || 1,
        selectedPid: state.ganttView ? state.ganttView.selectedPid : null
      };
    }
    const view = state.ganttView;
    if (!view.speed) view.speed = 1;
    const viewStart = Math.max(0, Math.min(makespan - view.span, view.start));
    const viewEnd = Math.min(makespan, viewStart + view.span);
    const viewSpan = Math.max(1, viewEnd - viewStart);
    const selectedPid = view.selectedPid;
    const playTime = view.playTime;

    const uid = 'g' + (++ganttRenderSeq);
    const processes = sim.fcfs.metrics;
    const legendLimit = 14;
    const legendItems = processes.slice(0, legendLimit);

    const tracks = [
      { key: 'fcfs', title: 'FCFS', res: sim.fcfs, color: ALGO_COLORS.fcfs },
      { key: 'rr', title: `Round Robin (q=${sim.quantum})`, res: sim.rr, color: ALGO_COLORS.rr },
      { key: 'rrhrrn', title: `RR-HRRN (q=${sim.quantum})`, res: sim.rrhrrn, color: ALGO_COLORS.rrhrrn }
    ];

    const minWT = Math.min(sim.fcfs.avgWaiting, sim.rr.avgWaiting, sim.rrhrrn.avgWaiting);
    const minRT = Math.min(sim.fcfs.avgResponse, sim.rr.avgResponse, sim.rrhrrn.avgResponse);
    const minSw = Math.min(sim.fcfs.contextSwitches, sim.rr.contextSwitches, sim.rrhrrn.contextSwitches);

    const svgW = 920;
    const padL = 12;
    const padR = 12;
    const plotW = svgW - padL - padR;
    const hasTopPins = Boolean(selectedPid);
    const barH = 38;

    const xOf = (t) => padL + ((t - viewStart) / viewSpan) * plotW;
    const tickStep = computeNiceStep(viewSpan, 10);
    const firstTick = Math.ceil(viewStart / tickStep) * tickStep;
    const rawTicks = [];
    for (let t = firstTick; t <= viewEnd; t += tickStep) rawTicks.push(t);

    const ticks = [viewStart];
    for (let i = 0; i < rawTicks.length; i++) {
      const t = rawTicks[i];
      if (t <= viewStart || t >= viewEnd) continue;
      if (xOf(t) - xOf(ticks[ticks.length - 1]) >= 34 && xOf(viewEnd) - xOf(t) >= 34) {
        ticks.push(t);
      }
    }
    if (viewEnd > viewStart) ticks.push(viewEnd);

    // Unique per-render <defs> so gradients & hatches survive dual-layer transitions cleanly
    const defsSvg = `
      <svg class="gantt-defs-svg" width="0" height="0" aria-hidden="true" focusable="false">
        <defs>
          <pattern id="${uid}-idle" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="8" height="8" fill="var(--svg-idle-bg)"></rect>
            <line x1="0" y1="0" x2="0" y2="8" stroke="var(--svg-idle-stripe)" stroke-width="2.4"></line>
          </pattern>
          <pattern id="${uid}-wait" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
            <rect width="6" height="6" fill="var(--gantt-wait-bg)"></rect>
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--gantt-wait-stripe)" stroke-width="2.2"></line>
          </pattern>
          ${PROCESS_PALETTE.map((p, idx) => `
            <linearGradient id="${uid}-p${idx}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${p.top}"></stop>
              <stop offset="52%" stop-color="${p.fill}"></stop>
              <stop offset="100%" stop-color="${p.bottom}"></stop>
            </linearGradient>
          `).join('')}
        </defs>
      </svg>
    `;

    const tracksHtml = tracks.map((tr, ti) => {
      const barY = (ti === 0 || hasTopPins) ? 16 : 5;
      const svgH = barY + barH + 21;
      const wtBest = Math.abs(tr.res.avgWaiting - minWT) < 1e-9;
      const rtBest = Math.abs(tr.res.avgResponse - minRT) < 1e-9;
      const swBest = tr.res.contextSwitches === minSw;

      let inner = `<rect x="${padL}" y="${barY}" width="${plotW}" height="${barH}" rx="8" class="gantt-rail-bg"></rect>`;

      // Crisp axis hairline baseline + vertical grid ticks
      inner += `<line x1="${padL}" y1="${barY + barH + 1}" x2="${padL + plotW}" y2="${barY + barH + 1}" class="gantt-axis-rule" shape-rendering="crispEdges"></line>`;
      ticks.forEach((tk) => {
        const tx = Math.round(xOf(tk)) + 0.5;
        inner += `<line x1="${tx}" y1="${barY + 1}" x2="${tx}" y2="${barY + barH}" class="gantt-gridline" shape-rendering="crispEdges"></line>`;
        inner += `<line x1="${tx}" y1="${barY + barH + 1}" x2="${tx}" y2="${barY + barH + 5}" class="gantt-tick-mark" shape-rendering="crispEdges"></line>`;
      });

      const slices = tr.res.gantt;
      let lo = 0;
      let hi = slices.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (slices[mid].end <= viewStart) lo = mid + 1;
        else hi = mid;
      }

      const maxDomSlices = 240;
      const visibleSlices = [];
      for (let i = lo; i < slices.length && slices[i].start < viewEnd; i++) {
        visibleSlices.push(slices[i]);
      }

      if (visibleSlices.length <= maxDomSlices) {
        const shouldPop = animateEntrance && playTime === null && visibleSlices.length <= 42;
        for (let i = 0; i < visibleSlices.length; i++) {
          const s = visibleSlices[i];
          const cs = Math.max(s.start, viewStart);
          const ce = Math.min(s.end, viewEnd);
          const rx = xOf(cs);
          const rw = Math.max(1.5, xOf(ce) - rx);
          const isIdle = s.processIndex < 0;
          const col = getProcessColor(s.processIndex, uid);
          const isDim = selectedPid && s.label !== selectedPid;
          const isFocused = selectedPid && s.label === selectedPid;

          const rrExtra = s.responseRatio !== undefined
            ? ` data-ratio="${s.responseRatio.toFixed(3)}" data-wait="${s.waitAtStart}" data-rem="${s.remBefore}"`
            : '';
          const cls = `gantt-slice${isIdle ? ' is-idle' : ''}${isDim ? ' is-dim' : ''}${isFocused ? ' is-focused' : ''}${shouldPop ? ' anim-pop' : ''}`;
          const delayStyle = shouldPop ? `animation-delay:${Math.min(i * 15 + ti * 45, 290)}ms;` : '';
          const opacityStyle = `opacity:${isDim ? 0.17 : 1};`;
          const rxCorner = rw > 9 ? 5.5 : 2;
          const gap = rw > 6 ? 0.65 : 0.25;
          const bx = rx + gap;
          const bw = Math.max(1.1, rw - gap * 2);

          inner += `<g class="${cls}" tabindex="0" role="button" aria-label="${escHtml(tr.title)}: ${escHtml(s.label)} từ ${s.start} đến ${s.end}" data-algo="${escHtml(tr.title)}" data-pid="${escHtml(s.label)}" data-pidx="${s.processIndex}" data-start="${s.start}" data-end="${s.end}"${rrExtra} style="${delayStyle}${opacityStyle}">`;
          inner += `<rect x="${bx.toFixed(2)}" y="${barY + 2.5}" width="${bw.toFixed(2)}" height="${barH - 5}" rx="${rxCorner}" fill="${col.fill}" class="gantt-slice-rect"></rect>`;
          if (!isIdle && bw >= 12) {
            inner += `<rect x="${(bx + 1.5).toFixed(2)}" y="${barY + 3.4}" width="${Math.max(0, bw - 3).toFixed(2)}" height="2.2" rx="1.1" fill="rgba(255,255,255,0.28)" pointer-events="none"></rect>`;
          }

          const labelText = isIdle ? (rw >= 44 ? 'IDLE' : '—') : s.label;
          const labelNeedW = labelText.length * 7.8 + 8;
          if (rw >= Math.max(22, labelNeedW)) {
            const durText = `${s.start}–${s.end}`;
            const ratioText = s.responseRatio !== undefined
              ? `${durText} · R=${s.responseRatio.toFixed(2)}`
              : '';
            const showRatio = !isIdle && ratioText && rw >= Math.max(96, ratioText.length * 6.3 + 12);
            const showDur = !isIdle && rw >= Math.max(48, durText.length * 6.3 + 10);
            const subText = showRatio ? ratioText : durText;
            inner += `<text x="${(rx + rw / 2).toFixed(1)}" y="${(barY + (showDur ? 17 : 24)).toFixed(1)}" text-anchor="middle" fill="${col.text}" class="gantt-slice-label">${escHtml(labelText)}</text>`;
            if (showDur) {
              inner += `<text x="${(rx + rw / 2).toFixed(1)}" y="${(barY + 32.5).toFixed(1)}" text-anchor="middle" fill="${col.text}" class="gantt-slice-dur">${subText}</text>`;
            }
          } else if (!isIdle && rw >= Math.max(15, s.label.length * 6.2 + 5)) {
            inner += `<text x="${(rx + rw / 2).toFixed(1)}" y="${(barY + 23.5).toFixed(1)}" text-anchor="middle" fill="${col.text}" class="gantt-slice-label is-compact">${escHtml(s.label)}</text>`;
          }
          inner += `</g>`;
        }
      } else {
        const buckets = 180;
        const bucketSpan = viewSpan / buckets;
        for (let b = 0; b < buckets; b++) {
          const bs = viewStart + b * bucketSpan;
          const be = bs + bucketSpan;
          const midSlice = findActiveSliceAt(slices, Math.floor((bs + be) / 2));
          if (!midSlice) continue;
          const col = getProcessColor(midSlice.processIndex, uid);
          const rx = xOf(bs);
          const rw = Math.max(1.5, xOf(be) - rx + 0.4);
          const isDim = selectedPid && midSlice.label !== selectedPid;
          inner += `<rect x="${rx.toFixed(2)}" y="${barY + 2.5}" width="${rw.toFixed(2)}" height="${barH - 5}" fill="${col.fill}" opacity="${isDim ? 0.16 : 0.95}" class="gantt-dense-cell" data-algo="${escHtml(tr.title)}" data-pid="${escHtml(midSlice.label)}" data-pidx="${midSlice.processIndex}" data-start="${midSlice.start}" data-end="${midSlice.end}"></rect>`;
        }
      }

      // LIFECYCLE OVERLAY FOR SELECTED PID: Waiting/Response Span + Arrival Pin + Completion Flag
      if (selectedPid) {
        const pm = tr.res.metrics.find((m) => m.pid === selectedPid);
        if (pm) {
          // 1. Hatched waiting span from Arrival -> FirstRun (shows Response Time visually!)
          if (pm.firstRun > pm.arrival && pm.firstRun > viewStart && pm.arrival < viewEnd) {
            const ws = Math.max(pm.arrival, viewStart);
            const we = Math.min(pm.firstRun, viewEnd);
            const wx = xOf(ws);
            const ww = Math.max(2, xOf(we) - wx);
            inner += `<rect x="${wx.toFixed(2)}" y="${barY + 5}" width="${ww.toFixed(2)}" height="${barH - 10}" rx="4" fill="url(#${uid}-wait)" class="gantt-wait-span"></rect>`;
            const waitLbl = `Chờ ${pm.response}`;
            if (ww >= waitLbl.length * 6.6 + 12) {
              inner += `<text x="${(wx + ww / 2).toFixed(1)}" y="${(barY + 23.5).toFixed(1)}" text-anchor="middle" class="gantt-wait-lbl">${waitLbl}</text>`;
            }
          }

          // 2. Arrival Pin (vertical dashed anchor + A=... badge)
          const showArrival = pm.arrival >= viewStart && pm.arrival <= viewEnd;
          const ax = xOf(pm.arrival);
          if (showArrival) {
            const aBadgeX = Math.max(padL + 16, Math.min(padL + plotW - 18, ax));
            inner += `<line x1="${ax.toFixed(2)}" y1="${barY - 2}" x2="${ax.toFixed(2)}" y2="${barY + barH + 2}" class="gantt-pin-line is-arrival" shape-rendering="crispEdges"></line>`;
            inner += `<polygon points="${(ax - 3.5).toFixed(1)},${barY - 3} ${(ax + 3.5).toFixed(1)},${barY - 3} ${ax.toFixed(1)},${barY + 2}" class="gantt-pin-head is-arrival"></polygon>`;
            inner += `<text x="${aBadgeX.toFixed(1)}" y="10.5" text-anchor="middle" class="gantt-pin-badge is-arrival">A=${pm.arrival}</text>`;
          }

          // 3. Completion Marker (C=... badge if non-overlapping with Arrival)
          const showDone = pm.completion >= viewStart && pm.completion <= viewEnd;
          if (showDone) {
            const cx = xOf(pm.completion);
            inner += `<line x1="${cx.toFixed(2)}" y1="${barY - 2}" x2="${cx.toFixed(2)}" y2="${barY + barH + 2}" class="gantt-pin-line is-done" shape-rendering="crispEdges"></line>`;
            inner += `<circle cx="${cx.toFixed(2)}" cy="${barY}" r="3" class="gantt-pin-head is-done"></circle>`;
            if (!showArrival || Math.abs(cx - ax) >= 42) {
              const cBadgeX = Math.max(padL + 18, Math.min(padL + plotW - 18, cx));
              inner += `<text x="${cBadgeX.toFixed(1)}" y="10.5" text-anchor="middle" class="gantt-pin-badge is-done">C=${pm.completion}</text>`;
            }
          }
        }
      }

      // Smooth 60fps in-place playback veil & playhead line (+ crisp time tag on Track 0)
      inner += `<rect x="${padL}" y="${barY + 1.5}" width="0" height="${barH - 3}" rx="4" class="gantt-future-veil"></rect>`;
      inner += `<line x1="${padL}" y1="${Math.max(1, barY - 3)}" x2="${padL}" y2="${barY + barH + 5}" opacity="0" class="gantt-playhead-line"></line>`;
      if (ti === 0) {
        inner += `<g class="gantt-playhead-tag" opacity="0" transform="translate(${padL + 26}, 0)">
          <rect x="-22" y="0.5" width="44" height="13.5" rx="6.75" class="gantt-playhead-tag-bg"></rect>
          <text x="0" y="10.3" text-anchor="middle" class="gantt-playhead-tag-txt">t=0</text>
        </g>`;
      }

      ticks.forEach((tk, idx) => {
        const tx = xOf(tk);
        let anchor = 'middle';
        if (idx === 0) anchor = 'start';
        else if (idx === ticks.length - 1) anchor = 'end';
        inner += `<text x="${tx.toFixed(1)}" y="${barY + barH + 17.5}" text-anchor="${anchor}" class="gantt-tick">${tk}</text>`;
      });

      if (makespan <= 50 && visibleSlices.length <= 16) {
        const boundarySet = new Set();
        visibleSlices.forEach((s) => {
          boundarySet.add(s.start);
          boundarySet.add(s.end);
        });
        const sortedB = Array.from(boundarySet).sort((a, b) => a - b);
        const occupiedX = ticks.map((tk) => xOf(tk));
        sortedB.forEach((bt) => {
          if (ticks.includes(bt)) return;
          const bx = xOf(bt);
          const tooClose = occupiedX.some((ox) => Math.abs(bx - ox) < 28);
          if (!tooClose) {
            const bSnap = Math.round(bx) + 0.5;
            inner += `<line x1="${bSnap}" y1="${barY + barH + 1}" x2="${bSnap}" y2="${barY + barH + 4}" class="gantt-tick-mark is-sub" shape-rendering="crispEdges"></line>`;
            inner += `<text x="${bx.toFixed(1)}" y="${barY + barH + 17.5}" text-anchor="middle" class="gantt-tick gantt-tick-sub">${bt}</text>`;
            occupiedX.push(bx);
          }
        });
      }

      return `
        <div class="gantt-track-card">
          <div class="gantt-track-head">
            <span class="gantt-track-name">
              <span class="track-accent-bar" style="background:${tr.color}"></span>
              ${escHtml(tr.title)}
            </span>
            <div class="gantt-track-metrics">
              <span class="metric-chip${wtBest ? ' is-winner' : ''}">Avg WT <strong>${fmtFixed(tr.res.avgWaiting, 2)}</strong></span>
              <span class="metric-chip${rtBest ? ' is-winner' : ''}">Avg RT <strong>${fmtFixed(tr.res.avgResponse, 2)}</strong></span>
              <span class="metric-chip${swBest ? ' is-winner' : ''}">Sw <strong>${tr.res.contextSwitches}</strong></span>
            </div>
          </div>
          <div class="gantt-svg-wrap">
            <svg viewBox="0 0 ${svgW} ${svgH}" class="gantt-svg" role="img" aria-label="Biểu đồ Gantt ${escHtml(tr.title)}">
              ${inner}
            </svg>
          </div>
        </div>
      `;
    }).join('');

    const zoomPct = Math.round((makespan / viewSpan) * 100);
    const maxPan = Math.max(0, makespan - viewSpan);
    const defaultInspectorHtml = selectedPid
      ? buildSelectedPidSummaryHtml(sim, selectedPid)
      : `<span>Di chuột hoặc bấm vào một khối tiến trình trên biểu đồ Gantt để soi <strong>mốc đến (Arrival)</strong>, <strong>khoảng chờ</strong> và tỷ số đáp ứng <code>R(t)</code>.</span>`;

    container.innerHTML = `
      <div class="gantt-root">
        ${defsSvg}
        <div class="gantt-toolbar">
          <div class="gantt-playback">
            <button type="button" class="btn-control btn-play${view.playing ? ' is-playing' : ''}" data-action="toggle-play" aria-label="${view.playing ? 'Tạm dừng mô phỏng' : 'Chạy mô phỏng theo thời gian'}">
              ${view.playing ? '❚❚ Tạm dừng' : '▶ Mô phỏng'}
            </button>
            <div class="gantt-step-group" role="group" aria-label="Bước từng mốc sự kiện Gantt">
              <button type="button" class="btn-step" data-action="step-event" data-dir="-1" title="Lùi về mốc sự kiện Gantt trước" aria-label="Lùi về mốc sự kiện trước">‹</button>
              <button type="button" class="btn-step" data-action="step-event" data-dir="1" title="Tiến tới mốc sự kiện Gantt tiếp theo" aria-label="Tiến tới mốc sự kiện tiếp theo">›</button>
            </div>
            <div class="speed-group" role="group" aria-label="Tốc độ mô phỏng">
              ${[0.5, 1, 2].map((sp) => `<button type="button" class="speed-btn${Math.abs((view.speed || 1) - sp) < 1e-6 ? ' is-active' : ''}" data-action="set-speed" data-speed="${sp}" aria-pressed="${Math.abs((view.speed || 1) - sp) < 1e-6}">${sp}×</button>`).join('')}
            </div>
            <button type="button" class="btn-control btn-reset-compact" data-action="reset-play" title="Đặt lại mô phỏng" aria-label="Đặt lại mô phỏng" ${playTime === null ? 'disabled' : ''}>↺</button>
            <label class="scrubber-wrap">
              <span class="sr-only">Mốc thời gian t</span>
              <input type="range" class="time-scrubber" data-action="scrub" min="0" max="${makespan}" step="${makespan <= 40 ? '0.1' : '1'}" value="${playTime === null ? makespan : playTime}" aria-label="Thanh trượt thời gian t">
            </label>
          </div>
          ${isLarge ? `
          <div class="gantt-zoom-controls">
            <span class="zoom-label">Khung: <strong>${Math.round(viewStart)}–${Math.round(viewEnd)}</strong>/${makespan} (${zoomPct}%)</span>
            <button type="button" class="btn-control btn-zoom-sq" data-action="zoom-in" title="Phóng to timeline">+</button>
            <button type="button" class="btn-control btn-zoom-sq" data-action="zoom-out" title="Thu nhỏ timeline">−</button>
            <button type="button" class="btn-control" data-action="zoom-all">Toàn bộ</button>
          </div>` : `
          <div class="gantt-summary-inline">
            <span>Tổng t: <strong>${makespan}</strong></span>
            <span>CPU bận: <strong>${fmtFixed(sim.fcfs.cpuUtilization, 1)}%</strong></span>
            ${sim.fcfs.totalIdle > 0 ? `<span>Rỗi: <strong>${sim.fcfs.totalIdle}</strong></span>` : ''}
          </div>`}
        </div>

        ${isLarge && maxPan > 0 ? `
        <div class="gantt-pan-bar">
          <span class="pan-caption">Cửa sổ thời gian (${sim.processCount} tiến trình):</span>
          <input type="range" class="pan-slider" data-action="pan" min="0" max="${maxPan}" step="1" value="${Math.round(viewStart)}" aria-label="Di chuyển khung thời gian biểu đồ Gantt">
        </div>` : ''}

        <div class="gantt-live-readout" data-live-readout aria-live="polite" hidden>
          <span class="readout-clock" data-ro="clock">t = 0 / ${makespan}</span>
          <span class="readout-item"><i class="dot dot-fcfs"></i>FCFS: <strong data-ro="fcfs">—</strong></span>
          <span class="readout-item"><i class="dot dot-rr"></i>RR: <strong data-ro="rr">—</strong></span>
          <span class="readout-item"><i class="dot dot-imp"></i>RR-HRRN: <strong data-ro="imp">—</strong></span>
        </div>

        <div class="gantt-tracks-stack" data-gantt-tracks>
          ${tracksHtml}
        </div>

        <div class="gantt-inspector" data-gantt-inspector aria-live="polite">
          ${defaultInspectorHtml}
        </div>

        <div class="gantt-legend" role="group" aria-label="Lọc nổi bật theo tiến trình">
          <span class="legend-heading">Tiến trình${selectedPid ? ' (đang soi)' : ''}:</span>
          ${legendItems.map((m) => {
            const c = getProcessColor(m.inputIndex);
            const active = selectedPid === m.pid;
            return `<button type="button" class="legend-chip${active ? ' is-active' : ''}" data-pid="${escHtml(m.pid)}" aria-pressed="${active}">
              <span class="legend-swatch" style="background:${c.solid}"></span>
              <span>${escHtml(m.pid)}</span>
            </button>`;
          }).join('')}
          ${processes.length > legendLimit ? `<span class="legend-more">+${processes.length - legendLimit} khác</span>` : ''}
          ${sim.fcfs.totalIdle > 0 ? `<span class="legend-idle"><span class="legend-swatch legend-swatch-idle"></span>[IDLE]</span>` : ''}
          ${selectedPid ? `<span class="legend-wait-key"><span class="legend-swatch legend-swatch-wait"></span>Chờ</span><button type="button" class="legend-clear" data-action="clear-pid">Bỏ soi</button>` : ''}
        </div>
      </div>
    `;

    // Sync initial playhead state if paused mid-way
    syncGanttPlayback(container, sim, view);

    const inspector = container.querySelector('[data-gantt-inspector]');
    const showSliceInfo = (el) => {
      if (!inspector) return;
      const algo = el.dataset.algo;
      const pid = el.dataset.pid;
      const start = Number(el.dataset.start);
      const end = Number(el.dataset.end);
      const dur = end - start;
      if (pid === 'IDLE') {
        inspector.innerHTML = `<span><strong>${escHtml(algo)}</strong> · <span class="insp-tag is-idle">[IDLE]</span> · Khoảng <code>${start} → ${end}</code> (thời lượng <strong>${dur}</strong>) — Chưa có tiến trình nào sẵn sàng.</span>`;
        return;
      }
      const pIdx = Number(el.dataset.pidx);
      const mF = pIdx >= 0 ? sim.fcfs.metrics[pIdx] : null;
      const ratioPart = el.dataset.ratio
        ? ` · <code>R(${start}) = 1 + ${el.dataset.wait}/${el.dataset.rem} = <strong>${el.dataset.ratio}</strong></code>`
        : '';
      const infoPart = mF ? ` · Arrival <code>${mF.arrival}</code>, Burst <code>${mF.burst}</code>` : '';
      inspector.innerHTML = `<span><strong>${escHtml(algo)}</strong> · <strong>${escHtml(pid)}</strong> · Đoạn <code>${start} → ${end}</code> (chạy <strong>${dur}</strong>)${infoPart}${ratioPart}</span>`;
    };

    const tracksWrap = container.querySelector('[data-gantt-tracks]');
    if (tracksWrap) {
      tracksWrap.addEventListener('mouseleave', () => {
        if (inspector) inspector.innerHTML = defaultInspectorHtml;
      });
    }

    container.querySelectorAll('.gantt-slice, .gantt-dense-cell').forEach((el) => {
      el.addEventListener('mouseenter', () => showSliceInfo(el));
      el.addEventListener('focus', () => showSliceInfo(el));
      el.addEventListener('click', () => {
        showSliceInfo(el);
        const pid = el.dataset.pid;
        if (pid && pid !== 'IDLE') {
          view.selectedPid = view.selectedPid === pid ? null : pid;
          callbacks.rerender('none');
        }
      });
    });

    container.querySelectorAll('.legend-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.pid;
        view.selectedPid = view.selectedPid === pid ? null : pid;
        callbacks.rerender('none');
      });
    });

    const clearBtn = container.querySelector('[data-action="clear-pid"]');
    if (clearBtn) clearBtn.addEventListener('click', () => { view.selectedPid = null; callbacks.rerender('none'); });

    const playBtn = container.querySelector('[data-action="toggle-play"]');
    if (playBtn) playBtn.addEventListener('click', () => callbacks.togglePlay(makespan, container, sim));

    const resetBtn = container.querySelector('[data-action="reset-play"]');
    if (resetBtn) resetBtn.addEventListener('click', () => callbacks.resetPlay(container, sim));

    container.querySelectorAll('[data-action="step-event"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dir = Number(btn.dataset.dir) || 1;
        if (callbacks.stepEvent) callbacks.stepEvent(dir, collectEventTimes(sim), container, sim);
      });
    });

    container.querySelectorAll('[data-action="set-speed"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        view.speed = Number(btn.dataset.speed) || 1;
        syncGanttPlayback(container, sim, view);
      });
    });

    const scrubber = container.querySelector('[data-action="scrub"]');
    if (scrubber) scrubber.addEventListener('input', (e) => callbacks.scrubTo(Number(e.target.value), container, sim));

    const zoomIn = container.querySelector('[data-action="zoom-in"]');
    if (zoomIn) {
      zoomIn.addEventListener('click', () => {
        view.span = Math.max(12, Math.round(view.span * 0.55));
        view.start = Math.min(view.start, Math.max(0, makespan - view.span));
        callbacks.rerender('none');
      });
    }
    const zoomOut = container.querySelector('[data-action="zoom-out"]');
    if (zoomOut) {
      zoomOut.addEventListener('click', () => {
        view.span = Math.min(makespan, Math.round(view.span * 1.8));
        view.start = Math.min(view.start, Math.max(0, makespan - view.span));
        callbacks.rerender('none');
      });
    }
    const zoomAll = container.querySelector('[data-action="zoom-all"]');
    if (zoomAll) {
      zoomAll.addEventListener('click', () => {
        view.span = makespan;
        view.start = 0;
        callbacks.rerender('none');
      });
    }
    const panSlider = container.querySelector('[data-action="pan"]');
    if (panSlider) {
      panSlider.addEventListener('input', (e) => {
        view.start = Number(e.target.value);
        callbacks.rerender('none');
      });
    }
  }

  // ============================================================================
  // CHART 1: INTERACTIVE 3-ALGORITHM METRIC COMPARISON
  // ============================================================================
  function renderComparisonChart(container, sim, state, callbacks) {
    const algos = [
      { key: 'fcfs', name: 'FCFS', cls: 'is-fcfs', color: ALGO_COLORS.fcfs, res: sim.fcfs },
      { key: 'rr', name: `Round Robin (q=${sim.quantum})`, cls: 'is-rr', color: ALGO_COLORS.rr, res: sim.rr },
      { key: 'rrhrrn', name: `RR-HRRN (q=${sim.quantum})`, cls: 'is-imp', color: ALGO_COLORS.rrhrrn, res: sim.rrhrrn }
    ];

    const focusAlgo = state.cmpFocusAlgo || null;
    const wtGainVsRr = sim.rr.avgWaiting > 0
      ? ((sim.rrhrrn.avgWaiting - sim.rr.avgWaiting) / sim.rr.avgWaiting) * 100
      : 0;
    const impBadge = wtGainVsRr < -0.5 ? `${wtGainVsRr.toFixed(1)}% WT vs RR` : 'Cải tiến';

    const timeMetrics = [
      { key: 'avgWaiting', label: 'Avg Waiting (WT)' },
      { key: 'avgResponse', label: 'Avg Response (RT)' },
      { key: 'avgTurnaround', label: 'Avg Turnaround (TAT)' }
    ];

    const maxTimeVal = Math.max(1, ...algos.flatMap((a) => timeMetrics.map((m) => a.res[m.key])));
    const svgW = 630;
    const svgH = 264;
    const padL = 56;
    const padR = 16;
    const padT = 30;
    const padB = 38;
    const plotW = svgW - padL - padR;
    const plotH = svgH - padT - padB;
    const yMax = maxTimeVal * 1.22;

    const groupW = plotW / timeMetrics.length;
    const barW = 36;
    const barGap = 15;
    const cmpUid = 'cmp' + (++ganttRenderSeq);

    let barsSvg = `
      <defs>
        <linearGradient id="${cmpUid}-fcfs" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--fcfs)" stop-opacity="0.96"></stop>
          <stop offset="100%" stop-color="var(--fcfs-dark)" stop-opacity="1"></stop>
        </linearGradient>
        <linearGradient id="${cmpUid}-rr" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--rr)" stop-opacity="0.96"></stop>
          <stop offset="100%" stop-color="var(--rr-dark)" stop-opacity="1"></stop>
        </linearGradient>
        <linearGradient id="${cmpUid}-rrhrrn" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--imp)" stop-opacity="0.96"></stop>
          <stop offset="100%" stop-color="var(--imp-dark)" stop-opacity="1"></stop>
        </linearGradient>
      </defs>
    `;
    for (let i = 0; i <= 4; i++) {
      const val = (yMax * i) / 4;
      const y = padT + plotH - (val / yMax) * plotH;
      barsSvg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${svgW - padR}" y2="${y.toFixed(1)}" class="chart-grid" shape-rendering="crispEdges"></line>`;
      barsSvg += `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="chart-axis-text">${fmtNum(val, 1)}</text>`;
    }

    timeMetrics.forEach((m, gi) => {
      const gx = padL + gi * groupW + groupW / 2;
      const totalGroupBarsW = 3 * barW + 2 * barGap;
      const startX = gx - totalGroupBarsW / 2;
      const minVal = Math.min(...algos.map((a) => a.res[m.key]));

      algos.forEach((a, ai) => {
        const val = a.res[m.key];
        const h = Math.max(3, (val / yMax) * plotH);
        const bx = startX + ai * (barW + barGap);
        const by = padT + plotH - h;
        const isBest = Math.abs(val - minVal) < 1e-9;
        const isDim = focusAlgo && focusAlgo !== a.key;
        const delay = (gi * 3 + ai) * 32;

        const fcfsBase = sim.fcfs[m.key];
        const diffPct = fcfsBase > 0 ? ((val - fcfsBase) / fcfsBase) * 100 : 0;
        const lblText = fmtNum(val, 2);
        const denseCls = lblText.length >= 6 ? ' is-dense' : '';

        barsSvg += `
          <g class="cmp-bar-group${isDim ? ' is-dim' : ''}" tabindex="0" role="button"
             data-cmp-algo="${a.key}" data-cmp-name="${escHtml(a.name)}"
             data-cmp-metric="${escHtml(m.label)}" data-cmp-val="${fmtFixed(val, 3)}"
             data-cmp-best="${isBest ? '1' : '0'}" data-cmp-diff="${diffPct.toFixed(1)}"
             aria-label="${escHtml(a.name)} — ${escHtml(m.label)}: ${fmtFixed(val, 3)}">
            <rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="6" fill="url(#${cmpUid}-${a.key})" opacity="${isBest ? 1 : 0.88}" class="cmp-bar-rect" style="animation-delay:${delay}ms"></rect>
            ${h >= 12 ? `<rect x="${(bx + 2).toFixed(1)}" y="${(by + 1.5).toFixed(1)}" width="${(barW - 4).toFixed(1)}" height="2.4" rx="1.2" fill="rgba(255,255,255,0.26)" pointer-events="none"></rect>` : ''}
            <text x="${(bx + barW / 2).toFixed(1)}" y="${(by - 7).toFixed(1)}" text-anchor="middle" class="chart-val-label${isBest ? ' is-best' : ''}${denseCls}">${lblText}</text>
          </g>
        `;
      });

      barsSvg += `<text x="${gx.toFixed(1)}" y="${svgH - 11}" text-anchor="middle" class="chart-cat-label">${escHtml(m.label)}</text>`;
    });

    const maxWPeak = Math.max(1, ...algos.map((a) => a.res.maxWaiting));
    const maxSwPeak = Math.max(1, ...algos.map((a) => a.res.contextSwitches));
    const minMaxW = Math.min(...algos.map((a) => a.res.maxWaiting));
    const minSw = Math.min(...algos.map((a) => a.res.contextSwitches));

    const renderHBarBlock = (title, subtitle, items, maxVal) => `
      <div class="hbar-block">
        <div class="hbar-head">
          <h4>${escHtml(title)}</h4>
          <span>${escHtml(subtitle)}</span>
        </div>
        <div class="hbar-list">
          ${items.map((it, idx) => {
            const pct = maxVal > 0 ? Math.max(it.val > 0 ? 4 : 0, (it.val / maxVal) * 100) : 0;
            const isDim = focusAlgo && focusAlgo !== it.key;
            return `
              <div class="hbar-row${isDim ? ' is-dim' : ''}" tabindex="0" role="button"
                   data-cmp-algo="${it.key}" data-cmp-name="${escHtml(it.fullName)}"
                   data-cmp-metric="${escHtml(title)}" data-cmp-val="${escHtml(it.display)}"
                   data-cmp-best="${it.best ? '1' : '0'}" data-cmp-diff="${it.diffNote}">
                <div class="hbar-row-top">
                  <span class="hbar-algo"><i class="dot" style="background:${it.color}"></i>${escHtml(it.name)}</span>
                  <span class="hbar-val${it.best ? ' is-best' : ''}">${escHtml(it.display)}</span>
                </div>
                <div class="hbar-track">
                  <div class="hbar-fill" style="width:${pct.toFixed(1)}%;background:${it.color};animation-delay:${idx * 60}ms"></div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    const maxWItems = algos.map((a) => ({
      key: a.key,
      name: a.key === 'fcfs' ? 'FCFS' : a.key === 'rr' ? 'Round Robin' : 'RR-HRRN',
      fullName: a.name,
      color: a.color,
      val: a.res.maxWaiting,
      display: `${a.res.maxWaiting} (${a.res.maxWaitingPid})`,
      best: a.res.maxWaiting === minMaxW,
      diffNote: `PID chờ lâu nhất: ${a.res.maxWaitingPid}`
    }));

    const swItems = algos.map((a) => ({
      key: a.key,
      name: a.key === 'fcfs' ? 'FCFS' : a.key === 'rr' ? 'Round Robin' : 'RR-HRRN',
      fullName: a.name,
      color: a.color,
      val: a.res.contextSwitches,
      display: `${a.res.contextSwitches} lần`,
      best: a.res.contextSwitches === minSw,
      diffNote: a.key === 'rrhrrn' && sim.rr.contextSwitches > 0
        ? `Giảm ${Math.round(((sim.rr.contextSwitches - a.res.contextSwitches) / sim.rr.contextSwitches) * 100)}% so với RR`
        : 'Chuyển ngữ cảnh CPU'
    }));

    container.innerHTML = `
      <div class="cmp-root">
        <div class="kpi-strip">
          ${algos.map((a) => {
            const isSel = focusAlgo === a.key;
            const isDim = focusAlgo && !isSel;
            return `
              <button type="button" class="kpi-card ${a.cls}${isSel ? ' is-selected' : ''}${isDim ? ' is-dim' : ''}" data-focus-algo="${a.key}" aria-pressed="${isSel}">
                <div class="kpi-top">
                  <span>${escHtml(a.name)}</span>
                  ${a.key === 'rrhrrn' ? `<span class="kpi-delta">${escHtml(impBadge)}</span>` : ''}
                </div>
                <div class="kpi-nums">
                  <span class="kpi-primary">${fmtFixed(a.res.avgWaiting, 2)}</span>
                  <span class="kpi-sub">Avg WT · RT <strong>${fmtFixed(a.res.avgResponse, 2)}</strong> · Sw <strong>${a.res.contextSwitches}</strong></span>
                </div>
              </button>
            `;
          }).join('')}
        </div>

        <div class="cmp-layout">
          <div class="cmp-primary">
            <div class="cmp-legend">
              ${algos.map((a) => `<button type="button" class="cmp-legend-btn${focusAlgo === a.key ? ' is-active' : ''}" data-focus-algo="${a.key}"><i class="dot" style="background:${a.color}"></i>${escHtml(a.name)}</button>`).join('')}
              ${focusAlgo ? `<button type="button" class="legend-clear" data-clear-algo>Hiện cả 3</button>` : `<span class="cmp-hint">Bấm thẻ/cột để lọc nổi bật</span>`}
            </div>
            <svg viewBox="0 0 ${svgW} ${svgH}" class="cmp-svg" role="img" aria-label="Biểu đồ cột so sánh Avg WT, Avg RT và Avg TAT của 3 thuật toán">
              ${barsSvg}
            </svg>
          </div>
          <div class="cmp-side">
            ${renderHBarBlock('Thời gian chờ cực đại (Max WT)', 'Kiểm tra công bằng & chống starvation', maxWItems, maxWPeak)}
            ${renderHBarBlock('Số lần đổi tiến trình (Switches)', 'Chi phí chuyển ngữ cảnh CPU', swItems, maxSwPeak)}
          </div>
        </div>

        <div class="chart-inspector" data-cmp-inspector aria-live="polite">
          <span>Di chuột lên từng cột hoặc bấm vào thẻ thuật toán phía trên để soi chi tiết &amp; lọc nổi bật từng thuật toán.</span>
        </div>
      </div>
    `;

    const inspector = container.querySelector('[data-cmp-inspector]');
    const showBarDetail = (el) => {
      if (!inspector) return;
      const name = el.dataset.cmpName;
      const metric = el.dataset.cmpMetric;
      const val = el.dataset.cmpVal;
      const best = el.dataset.cmpBest === '1';
      const diff = el.dataset.cmpDiff;
      const extra = /^-?\d+(\.\d+)?$/.test(diff)
        ? (el.dataset.cmpAlgo === 'fcfs' ? 'Mốc đối chiếu cơ sở (FCFS)' : `Chênh lệch so với FCFS: <strong>${Number(diff) > 0 ? '+' : ''}${diff}%</strong>`)
        : escHtml(diff);
      inspector.innerHTML = `<span><strong>${escHtml(name)}</strong> · ${escHtml(metric)}: <code><strong>${escHtml(val)}</strong></code>${best ? ' · <strong style="color:var(--imp-dark)">★ Tốt nhất</strong>' : ''} · ${extra}</span>`;
    };

    container.querySelectorAll('[data-focus-algo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.focusAlgo;
        state.cmpFocusAlgo = state.cmpFocusAlgo === key ? null : key;
        callbacks.rerender('none');
      });
    });

    const clearBtn = container.querySelector('[data-clear-algo]');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        state.cmpFocusAlgo = null;
        callbacks.rerender('none');
      });
    }

    container.querySelectorAll('.cmp-bar-group, .hbar-row').forEach((el) => {
      el.addEventListener('mouseenter', () => showBarDetail(el));
      el.addEventListener('focus', () => showBarDetail(el));
      el.addEventListener('click', () => {
        showBarDetail(el);
        const key = el.dataset.cmpAlgo;
        state.cmpFocusAlgo = state.cmpFocusAlgo === key ? null : key;
        callbacks.rerender('none');
      });
    });
  }

  // ============================================================================
  // CHART 2: INTERACTIVE MULTI-QUANTUM SENSITIVITY CHART
  // ============================================================================
  function renderMultiQuantumChart(container, processes, activeQ, state, callbacks) {
    const Scheduler = root.CPUSim.Scheduler;
    const metricKey = state.mqMetric || 'avgWaiting';
    if (!state.mqVisible) state.mqVisible = { fcfs: true, rr: true, rrhrrn: true };
    const vis = state.mqVisible;

    const metricMeta = {
      avgWaiting: { label: 'Avg Waiting (WT)' },
      avgResponse: { label: 'Avg Response (RT)' },
      contextSwitches: { label: 'Số lần đổi tiến trình' },
      maxWaiting: { label: 'Max Waiting' }
    };

    const qList = Scheduler.buildQuantumSweepList(activeQ, processes);
    const mq = getCachedMultiQuantum(Scheduler, processes, qList);

    const fcfsVal = mq.fcfs[metricKey];
    const activeVals = [];
    if (vis.fcfs) activeVals.push(fcfsVal);
    if (vis.rr) activeVals.push(...mq.points.map((p) => p.rr[metricKey]));
    if (vis.rrhrrn) activeVals.push(...mq.points.map((p) => p.rrhrrn[metricKey]));
    const maxY = Math.max(1, ...(activeVals.length ? activeVals : [fcfsVal])) * 1.24;

    const svgW = 880;
    const svgH = 304;
    const padL = 74;
    const padR = 118;
    const padT = 34;
    const padB = 42;
    const plotW = svgW - padL - padR;
    const plotH = svgH - padT - padB;
    const innerPadX = qList.length > 1 ? 38 : 0;
    const mqUid = 'mq' + (++ganttRenderSeq);

    const xOf = (idx) => (qList.length === 1
      ? padL + plotW / 2
      : padL + innerPadX + (idx / (qList.length - 1)) * (plotW - 2 * innerPadX));
    const yOf = (val) => padT + plotH - (val / maxY) * plotH;

    let svg = `
      <defs>
        <linearGradient id="${mqUid}-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--imp)" stop-opacity="0.22"></stop>
          <stop offset="100%" stop-color="var(--imp)" stop-opacity="0.01"></stop>
        </linearGradient>
      </defs>
    `;

    for (let i = 0; i <= 4; i++) {
      const v = (maxY * i) / 4;
      const y = yOf(v);
      svg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${svgW - padR}" y2="${y.toFixed(1)}" class="chart-grid" shape-rendering="crispEdges"></line>`;
      svg += `<text x="${padL - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="chart-axis-text">${fmtNum(v, 1)}</text>`;
    }

    const rrPath = mq.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(p.rr[metricKey]).toFixed(1)}`).join(' ');
    const impPath = mq.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(p.rrhrrn[metricKey]).toFixed(1)}`).join(' ');

    if (vis.rrhrrn && mq.points.length > 1) {
      const areaPath = `${impPath} L ${xOf(mq.points.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${xOf(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
      svg += `<path d="${areaPath}" fill="url(#${mqUid}-area)"></path>`;
    }

    // Dedicated right-margin callout pill pinned directly to the FCFS dashed line (100% outside data zone!)
    if (vis.fcfs) {
      const yFcfs = yOf(fcfsVal);
      const plotEndX = svgW - padR;
      svg += `<line x1="${padL}" y1="${yFcfs.toFixed(1)}" x2="${plotEndX}" y2="${yFcfs.toFixed(1)}" stroke="${ALGO_COLORS.fcfs}" stroke-width="2" stroke-dasharray="6 5"></line>`;

      const fcfsValText = fmtNum(fcfsVal, 2);
      const fcfsLabel = `FCFS ${fcfsValText}`;
      const pillW = Math.min(padR - 10, Math.max(82, fcfsLabel.length * 6.9 + 14));
      const pillH = 22;
      const pillX = plotEndX + 6;
      const pillY = Math.max(6, Math.min(svgH - padB - pillH + 8, yFcfs - pillH / 2));

      svg += `<g class="mq-fcfs-pill">
        <line x1="${plotEndX}" y1="${yFcfs.toFixed(1)}" x2="${pillX}" y2="${(pillY + pillH / 2).toFixed(1)}" stroke="${ALGO_COLORS.fcfs}" stroke-width="1.4"></line>
        <rect x="${pillX.toFixed(1)}" y="${pillY.toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH}" rx="11" class="mq-fcfs-pill-bg"></rect>
        <text x="${(pillX + pillW / 2).toFixed(1)}" y="${(pillY + 14.6).toFixed(1)}" text-anchor="middle" fill="${ALGO_COLORS.fcfs}" class="mq-ref-label">${fcfsLabel}</text>
      </g>`;
    }

    if (vis.rr) svg += `<path d="${rrPath}" fill="none" stroke="${ALGO_COLORS.rr}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" class="mq-line-anim"></path>`;
    if (vis.rrhrrn) svg += `<path d="${impPath}" fill="none" stroke="${ALGO_COLORS.rrhrrn}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" class="mq-line-anim"></path>`;

    const colSpan = qList.length > 1 ? (plotW - 2 * innerPadX) / (qList.length - 1) : 120;
    const hitW = Math.min(82, colSpan * 0.82);

    const floorLimit = padT + plotH - 5;
    const ceilLimit = 14;

    mq.points.forEach((p, i) => {
      const x = xOf(i);
      const yR = yOf(p.rr[metricKey]);
      const yI = yOf(p.rrhrrn[metricKey]);
      const isActiveQ = p.q === activeQ;
      const gain = p.rr[metricKey] > 0 ? ((p.rrhrrn[metricKey] - p.rr[metricKey]) / p.rr[metricKey]) * 100 : 0;

      const txtR = fmtNum(p.rr[metricKey], 2);
      const txtI = fmtNum(p.rrhrrn[metricKey], 2);

      // 2D Collision-Free Vertical Label Solver per column
      let lblYR = yR - 12;
      let lblYI = yI - 12;

      if (vis.rr && vis.rrhrrn) {
        const gap = Math.abs(yR - yI);
        const rHigher = yR <= yI; // smaller SVG y = higher on screen
        const nearFloor = Math.max(yR, yI) > floorLimit - 20;

        if (nearFloor && gap < 28) {
          // Both dots sit near y=0 (e.g., idle.txt / single.txt): stack cleanly UPWARD so never touches X-axis
          const topY = Math.min(yR, yI);
          if (rHigher) {
            lblYR = topY - 28;
            lblYI = topY - 12;
          } else {
            lblYI = topY - 28;
            lblYR = topY - 12;
          }
        } else if (gap < 48) {
          // Close or crossing lines: higher point ALWAYS above, lower point ALWAYS below!
          if (rHigher) {
            lblYR = Math.max(ceilLimit, yR - 13);
            lblYI = Math.min(floorLimit, yI + 19);
          } else {
            lblYI = Math.max(ceilLimit, yI - 13);
            lblYR = Math.min(floorLimit, yR + 19);
          }
        } else {
          lblYR = Math.max(ceilLimit, yR - 12);
          lblYI = Math.max(ceilLimit, yI - 12);
        }

        // Strict vertical separation invariant between lblYR and lblYI
        if (Math.abs(lblYR - lblYI) < 16) {
          if (rHigher) {
            lblYR = Math.min(lblYR, lblYI - 16);
          } else {
            lblYI = Math.min(lblYI, lblYR - 16);
          }
        }
      } else if (vis.rr) {
        if (lblYR < ceilLimit) lblYR = Math.min(floorLimit, yR + 19);
      } else if (vis.rrhrrn) {
        if (lblYI < ceilLimit) lblYI = Math.min(floorLimit, yI + 19);
      }

      svg += `<g class="mq-col-hit" tabindex="0" role="button" data-q="${p.q}"
                 data-fcfs="${fmtFixed(fcfsVal, 2)}" data-rr="${fmtFixed(p.rr[metricKey], 2)}"
                 data-imp="${fmtFixed(p.rrhrrn[metricKey], 2)}" data-gain="${gain.toFixed(1)}"
                 aria-label="Chọn lượng tử q = ${p.q}: RR ${txtR}, RR-HRRN ${txtI}">`;
      svg += `<rect x="${(x - hitW / 2).toFixed(1)}" y="${padT}" width="${hitW.toFixed(1)}" height="${plotH + 30}" fill="transparent"></rect>`;
      svg += `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + plotH}" stroke="var(--svg-zero)" stroke-width="1.3" stroke-dasharray="3 3" class="${isActiveQ ? '' : 'mq-hover-guide'}" opacity="${isActiveQ ? '0.35' : '0'}"></line>`;

      if (vis.rr) {
        svg += `<circle cx="${x.toFixed(1)}" cy="${yR.toFixed(1)}" r="${isActiveQ ? 6.8 : 5.2}" fill="var(--surface-solid)" stroke="${ALGO_COLORS.rr}" stroke-width="2.6"></circle>`;
        svg += `<text x="${x.toFixed(1)}" y="${lblYR.toFixed(1)}" text-anchor="middle" fill="${ALGO_COLORS.rr}" class="chart-val-label mq-pt-label">${txtR}</text>`;
      }
      if (vis.rrhrrn) {
        svg += `<circle cx="${x.toFixed(1)}" cy="${yI.toFixed(1)}" r="${isActiveQ ? 6.8 : 5.2}" fill="${ALGO_COLORS.rrhrrn}" stroke="var(--surface-solid)" stroke-width="2.2"></circle>`;
        svg += `<text x="${x.toFixed(1)}" y="${lblYI.toFixed(1)}" text-anchor="middle" fill="${ALGO_COLORS.rrhrrn}" class="chart-val-label mq-pt-label is-best">${txtI}</text>`;
      }
      svg += `<text x="${x.toFixed(1)}" y="${svgH - 12}" text-anchor="middle" class="chart-cat-label${isActiveQ ? ' is-active-q' : ''}">q = ${p.q}${isActiveQ ? ' ★' : ''}</text>`;
      svg += `</g>`;
    });

    container.innerHTML = `
      <div class="mq-wrap">
        <div class="mq-top">
          <div class="seg-group" role="group" aria-label="Chọn chỉ số đánh giá đa lượng tử">
            ${Object.entries(metricMeta).map(([k, info]) => `
              <button type="button" class="seg-btn${k === metricKey ? ' is-active' : ''}" data-mq-metric="${k}">${escHtml(info.label)}</button>
            `).join('')}
          </div>
          <div class="cmp-legend">
            <button type="button" class="cmp-legend-btn${vis.fcfs ? '' : ' is-hidden-series'}" data-toggle-series="fcfs"><i class="dot" style="background:${ALGO_COLORS.fcfs}"></i>FCFS</button>
            <button type="button" class="cmp-legend-btn${vis.rr ? '' : ' is-hidden-series'}" data-toggle-series="rr"><i class="dot" style="background:${ALGO_COLORS.rr}"></i>Round Robin</button>
            <button type="button" class="cmp-legend-btn${vis.rrhrrn ? '' : ' is-hidden-series'}" data-toggle-series="rrhrrn"><i class="dot" style="background:${ALGO_COLORS.rrhrrn}"></i>RR-HRRN</button>
          </div>
        </div>
        <div style="flex:1 0 auto;display:flex;align-items:center">
          <svg viewBox="0 0 ${svgW} ${svgH}" class="mq-svg" role="img" aria-label="Biểu đồ khảo sát ảnh hưởng của lượng tử q">
            ${svg}
          </svg>
        </div>
        <div class="chart-inspector" data-mq-inspector aria-live="polite">
          <span>Di chuột lên bất kỳ điểm <code>q</code> nào để đối chiếu chi tiết, hoặc bấm trực tiếp để áp dụng <code>q</code> cho toàn bộ mô phỏng.</span>
        </div>
        <div class="mq-q-strip" role="group" aria-label="Chuyển nhanh giá trị q">
          <span class="mq-q-hint">Áp dụng nhanh <code>q</code>:</span>
          ${qList.map((qv) => `
            <button type="button" class="q-pill${qv === activeQ ? ' is-active' : ''}" data-set-q="${qv}">q = ${qv}</button>
          `).join('')}
        </div>
      </div>
    `;

    const inspector = container.querySelector('[data-mq-inspector]');
    const showQInfo = (el) => {
      if (!inspector) return;
      const q = el.dataset.q;
      const g = Number(el.dataset.gain);
      const gainStr = g < 0 ? `<strong style="color:var(--imp-dark)">giảm ${Math.abs(g).toFixed(1)}% vs RR</strong>` : g > 0 ? `+${g.toFixed(1)}% vs RR` : 'bằng RR';
      inspector.innerHTML = `<span>Tại <code><strong>q = ${q}</strong></code> (${escHtml(metricMeta[metricKey].label)}): FCFS = <code>${el.dataset.fcfs}</code> · RR = <code>${el.dataset.rr}</code> · RR-HRRN = <code><strong>${el.dataset.imp}</strong></code> (${gainStr}). Bấm để áp dụng!</span>`;
    };

    container.querySelectorAll('.mq-col-hit').forEach((el) => {
      el.addEventListener('mouseenter', () => showQInfo(el));
      el.addEventListener('focus', () => showQInfo(el));
      el.addEventListener('click', () => callbacks.setQuantum(Number(el.dataset.q)));
    });

    container.querySelectorAll('[data-toggle-series]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.toggleSeries;
        const enabledCount = Object.values(vis).filter(Boolean).length;
        if (vis[key] && enabledCount <= 1) return; // keep at least 1 visible
        vis[key] = !vis[key];
        callbacks.rerender('none');
      });
    });

    container.querySelectorAll('[data-mq-metric]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.mqMetric = btn.dataset.mqMetric;
        callbacks.rerender('none');
      });
    });
    container.querySelectorAll('[data-set-q]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.setQuantum(Number(btn.dataset.setQ)));
    });
  }

  // ============================================================================
  // CHART 3: INTERACTIVE PROCESS-LEVEL DELTA IMPACT (FCFS -> RR / RR-HRRN)
  // ============================================================================
  function renderProcessDeltaChart(container, sim, state, callbacks) {
    const target = state.deltaTarget || 'rr';
    const field = state.deltaField || 'deltaWait';
    const sortMode = state.deltaSort || 'file'; // 'file' | 'best' | 'worst'
    const diff = target === 'rr' ? sim.diffFcfsToRr : sim.diffFcfsToImp;
    const targetName = target === 'rr' ? `Round Robin (q=${sim.quantum})` : `RR-HRRN (q=${sim.quantum})`;

    let displayRows = diff.rows.slice();
    let truncatedNote = '';
    if (sortMode === 'best') {
      displayRows.sort((a, b) => a[field] - b[field]);
    } else if (sortMode === 'worst') {
      displayRows.sort((a, b) => b[field] - a[field]);
    }

    if (displayRows.length > 18) {
      if (sortMode === 'file') {
        const sorted = displayRows.slice().sort((a, b) => a[field] - b[field]);
        displayRows = [...sorted.slice(0, 9), ...sorted.slice(-9)];
        truncatedNote = `Đang hiển thị 9 tiến trình cải thiện mạnh nhất và 9 tiến trình tăng chờ nhiều nhất trong tổng số ${diff.rows.length} tiến trình.`;
      } else {
        displayRows = displayRows.slice(0, 18);
        truncatedNote = `Đang hiển thị Top 18 trong tổng số ${diff.rows.length} tiến trình theo bộ lọc sắp xếp.`;
      }
    }

    const maxAbs = Math.max(1, ...displayRows.map((r) => Math.abs(r[field])));
    const rowH = 28;
    const padL = 74;
    const padR = 118;
    const padT = 28;
    const padB = 14;
    const svgW = 860;
    const svgH = Math.max(175, padT + displayRows.length * rowH + padB);
    const plotW = svgW - padL - padR;
    const centerX = padL + plotW / 2;
    const halfW = plotW / 2 - 58;

    let rowsSvg = '';
    rowsSvg += `<line x1="${centerX.toFixed(1)}" y1="${padT - 8}" x2="${centerX.toFixed(1)}" y2="${svgH - padB + 4}" stroke="var(--svg-zero)" stroke-width="1.6"></line>`;
    rowsSvg += `<text x="${(centerX - 10).toFixed(1)}" y="16" text-anchor="end" fill="${ALGO_COLORS.rrhrrn}" class="delta-axis-head">← Phục vụ sớm / giảm chờ (Δ &lt; 0)</text>`;
    rowsSvg += `<text x="${(centerX + 10).toFixed(1)}" y="16" text-anchor="start" fill="${ALGO_COLORS.rr}" class="delta-axis-head">Chờ lâu hơn (Δ &gt; 0) →</text>`;

    displayRows.forEach((r, idx) => {
      const y = padT + idx * rowH;
      const midY = y + rowH / 2;
      const val = r[field];
      const barLen = (Math.abs(val) / maxAbs) * halfW;
      const isGood = val < 0;
      const isBad = val > 0;
      const color = isGood ? ALGO_COLORS.rrhrrn : isBad ? ALGO_COLORS.rr : 'var(--ink-muted)';
      const xBar = isGood ? centerX - barLen : centerX;
      const isSel = state.deltaSelectedPid === r.pid;

      rowsSvg += `<g class="delta-row-group${isSel ? ' is-selected' : ''}" tabindex="0" role="button"
                     data-pid="${escHtml(r.pid)}" data-arr="${r.arrival}" data-burst="${r.burst}"
                     data-fwt="${r.fcfsWait}" data-owt="${r.otherWait}" data-dwt="${r.deltaWait}"
                     data-frt="${r.fcfsResp}" data-ort="${r.otherResp}" data-drt="${r.deltaResponse}"
                     data-status="${escHtml(r.status)}"
                     aria-label="Tiến trình ${escHtml(r.pid)}: chênh lệch ${val}">`;
      rowsSvg += `<rect x="4" y="${y.toFixed(1)}" width="${svgW - 8}" height="${rowH}" rx="6" class="delta-row-bg"></rect>`;
      rowsSvg += `<line x1="${padL}" y1="${(y + rowH).toFixed(1)}" x2="${svgW - padR}" y2="${(y + rowH).toFixed(1)}" stroke="var(--svg-grid)" stroke-width="1"></line>`;
      rowsSvg += `<text x="${padL - 10}" y="${(midY + 4.5).toFixed(1)}" text-anchor="end" class="delta-pid">${escHtml(r.pid)}</text>`;

      if (val === 0) {
        rowsSvg += `<circle cx="${centerX.toFixed(1)}" cy="${midY.toFixed(1)}" r="4.2" fill="var(--ink-muted)"></circle>`;
        rowsSvg += `<text x="${(centerX + 10).toFixed(1)}" y="${(midY + 4.5).toFixed(1)}" class="delta-num" fill="var(--ink-secondary)">0</text>`;
      } else {
        const origin = isGood ? 'right center' : 'left center';
        rowsSvg += `<rect x="${xBar.toFixed(1)}" y="${(midY - 7.5).toFixed(1)}" width="${Math.max(4, barLen).toFixed(1)}" height="15" rx="4" fill="${color}" opacity="0.92" class="delta-bar-anim" style="transform-origin:${origin};animation-delay:${Math.min(idx * 20, 240)}ms"></rect>`;
        const labelX = isGood ? xBar - 7 : xBar + barLen + 7;
        const anchor = isGood ? 'end' : 'start';
        const sign = val > 0 ? '+' : '';
        rowsSvg += `<text x="${labelX.toFixed(1)}" y="${(midY + 4.5).toFixed(1)}" text-anchor="${anchor}" fill="${color}" class="delta-num">${sign}${val}</text>`;
      }

      const rawSummary = field === 'deltaWait' ? `${r.fcfsWait} → ${r.otherWait}` : `${r.fcfsResp} → ${r.otherResp}`;
      rowsSvg += `<text x="${svgW - 8}" y="${(midY + 4.5).toFixed(1)}" text-anchor="end" class="delta-meta">${rawSummary}</text>`;
      rowsSvg += `</g>`;
    });

    container.innerHTML = `
      <div class="delta-wrap">
        <div class="delta-controls">
          <div class="seg-group" role="group" aria-label="Chọn cặp so sánh">
            <button type="button" class="seg-btn${target === 'rr' ? ' is-active' : ''}" data-delta-target="rr">FCFS → Round Robin</button>
            <button type="button" class="seg-btn${target === 'rrhrrn' ? ' is-active' : ''}" data-delta-target="rrhrrn">FCFS → RR-HRRN</button>
          </div>
          <div class="seg-group" role="group" aria-label="Chọn chỉ số chênh lệch">
            <button type="button" class="seg-btn${field === 'deltaWait' ? ' is-active' : ''}" data-delta-field="deltaWait">Δ Chờ (WT)</button>
            <button type="button" class="seg-btn${field === 'deltaResponse' ? ' is-active' : ''}" data-delta-field="deltaResponse">Δ Đáp ứng (RT)</button>
          </div>
          <div class="seg-group" role="group" aria-label="Sắp xếp tiến trình">
            <button type="button" class="seg-btn${sortMode === 'file' ? ' is-active' : ''}" data-delta-sort="file">Thứ tự</button>
            <button type="button" class="seg-btn${sortMode === 'best' ? ' is-active' : ''}" data-delta-sort="best">Giảm nhất</button>
            <button type="button" class="seg-btn${sortMode === 'worst' ? ' is-active' : ''}" data-delta-sort="worst">Tăng nhất</button>
          </div>
        </div>

        <div class="delta-summary-strip">
          <span><strong>${escHtml(targetName)}</strong> vs FCFS:</span>
          <span class="delta-stat is-good">Phục vụ sớm hơn: <strong>${diff.servedEarlier}</strong></span>
          <span class="delta-stat is-good">Giảm chờ: <strong>${diff.waitImproved}</strong></span>
          <span class="delta-stat is-bad">Chờ lâu hơn: <strong>${diff.waitWorsened}</strong></span>
          <span class="delta-stat">Không đổi: <strong>${diff.waitSame}</strong></span>
        </div>

        ${truncatedNote ? `<p class="delta-note">${escHtml(truncatedNote)}</p>` : ''}

        <div class="delta-svg-scroll">
          <svg viewBox="0 0 ${svgW} ${svgH}" class="delta-svg" role="img" aria-label="Biểu đồ chênh lệch thời gian từng tiến trình khi chuyển từ FCFS">
            ${rowsSvg}
          </svg>
        </div>

        <div class="chart-inspector" data-delta-inspector aria-live="polite">
          <span>Di chuột hoặc bấm vào một tiến trình để xem chi tiết &amp; nhảy thẳng tới vị trí của nó trên Biểu đồ Gantt.</span>
        </div>
      </div>
    `;

    const inspector = container.querySelector('[data-delta-inspector]');
    const showRowInfo = (el) => {
      if (!inspector) return;
      const pid = el.dataset.pid;
      const dwt = Number(el.dataset.dwt);
      const drt = Number(el.dataset.drt);
      inspector.innerHTML = `
        <span><strong>${escHtml(pid)}</strong> (A=${el.dataset.arr}, B=${el.dataset.burst}) · WT: <code>${el.dataset.fwt} → ${el.dataset.owt}</code> (${dwt > 0 ? '+' : ''}${dwt}) · RT: <code>${el.dataset.frt} → ${el.dataset.ort}</code> (${drt > 0 ? '+' : ''}${drt}) · <strong>${escHtml(el.dataset.status)}</strong></span>
        <button type="button" class="btn-ghost-sm" data-jump-gantt-pid="${escHtml(pid)}">Soi ${escHtml(pid)} trên Gantt →</button>
      `;
      const jumpBtn = inspector.querySelector('[data-jump-gantt-pid]');
      if (jumpBtn) {
        jumpBtn.addEventListener('click', () => callbacks.focusPidOnGantt(pid));
      }
    };

    container.querySelectorAll('.delta-row-group').forEach((el) => {
      el.addEventListener('mouseenter', () => showRowInfo(el));
      el.addEventListener('focus', () => showRowInfo(el));
      el.addEventListener('click', () => {
        state.deltaSelectedPid = el.dataset.pid;
        container.querySelectorAll('.delta-row-group').forEach((g) => g.classList.toggle('is-selected', g === el));
        showRowInfo(el);
      });
    });

    container.querySelectorAll('[data-delta-target]').forEach((btn) => {
      btn.addEventListener('click', () => { state.deltaTarget = btn.dataset.deltaTarget; callbacks.rerender('none'); });
    });
    container.querySelectorAll('[data-delta-field]').forEach((btn) => {
      btn.addEventListener('click', () => { state.deltaField = btn.dataset.deltaField; callbacks.rerender('none'); });
    });
    container.querySelectorAll('[data-delta-sort]').forEach((btn) => {
      btn.addEventListener('click', () => { state.deltaSort = btn.dataset.deltaSort; callbacks.rerender('none'); });
    });
  }

  // ============================================================================
  // CHART 4: PROCESS METRICS TABLE & INVARIANT VERIFICATION
  // ============================================================================
  function renderMetricsTable(container, sim, state, callbacks) {
    const algoKey = state.tableAlgo || 'rrhrrn';
    const res = sim[algoKey] || sim.rrhrrn;
    const query = (state.tableQuery || '').trim().toLowerCase();
    const sortKey = state.tableSortKey || 'inputIndex';
    const sortDir = state.tableSortDir || 1;
    const page = state.tablePage || 1;
    const pageSize = 25;

    let rows = res.metrics.slice();
    if (query) rows = rows.filter((m) => m.pid.toLowerCase().includes(query));
    rows.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === 'string') return av.localeCompare(bv, undefined, { numeric: true }) * sortDir;
      return (av - bv) * sortDir;
    });

    const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
    const safePage = Math.min(page, totalPages);
    const pagedRows = rows.slice((safePage - 1) * pageSize, safePage * pageSize);

    const cols = [
      { key: 'pid', label: 'PID' },
      { key: 'arrival', label: 'Arrival' },
      { key: 'burst', label: 'Burst' },
      { key: 'firstRun', label: 'FirstRun' },
      { key: 'completion', label: 'Completion' },
      { key: 'turnaround', label: 'Turnaround' },
      { key: 'waiting', label: 'Waiting' },
      { key: 'response', label: 'Response' },
      { key: 'executedOnGantt', label: 'Gantt == Burst' }
    ];

    container.innerHTML = `
      <div class="table-view-wrap">
        <div class="table-controls">
          <div class="seg-group" role="group" aria-label="Chọn thuật toán xem bảng chi tiết">
            <button type="button" class="seg-btn${algoKey === 'fcfs' ? ' is-active' : ''}" data-table-algo="fcfs">FCFS</button>
            <button type="button" class="seg-btn${algoKey === 'rr' ? ' is-active' : ''}" data-table-algo="rr">Round Robin (q=${sim.quantum})</button>
            <button type="button" class="seg-btn${algoKey === 'rrhrrn' ? ' is-active' : ''}" data-table-algo="rrhrrn">RR-HRRN (q=${sim.quantum})</button>
          </div>
          <div class="table-search-wrap">
            <label class="sr-only" for="pid-filter-input">Tìm mã tiến trình</label>
            <input id="pid-filter-input" type="search" class="table-search" placeholder="Lọc mã PID..." value="${escHtml(state.tableQuery || '')}">
          </div>
        </div>

        <div class="verify-banner ${res.valid ? 'is-pass' : 'is-fail'}">
          <strong>${res.valid ? '✓ Xác minh bất biến verifySchedule: ĐẠT (100%)' : '✕ Lỗi xác minh: ' + escHtml(res.verifyError)}</strong>
          <span>Avg WT: <strong>${fmtFixed(res.avgWaiting, 3)}</strong> · Avg RT: <strong>${fmtFixed(res.avgResponse, 3)}</strong> · Avg TAT: <strong>${fmtFixed(res.avgTurnaround, 3)}</strong> · Switches: <strong>${res.contextSwitches}</strong></span>
        </div>

        <div tabindex="0" role="region" aria-label="Bảng chỉ số từng tiến trình" class="table-wrapper">
          <table class="metrics-table">
            <thead>
              <tr>
                ${cols.map((c) => {
                  const isSorted = sortKey === c.key;
                  const ariaSort = isSorted ? (sortDir === 1 ? 'ascending' : 'descending') : 'none';
                  const arrow = isSorted ? (sortDir === 1 ? ' ↑' : ' ↓') : '';
                  return `<th scope="col" aria-sort="${ariaSort}"><button type="button" class="th-sort-btn" data-sort="${c.key}">${escHtml(c.label)}${arrow}</button></th>`;
                }).join('')}
              </tr>
            </thead>
            <tbody>
              ${pagedRows.length === 0 ? `<tr><td colspan="9" class="table-empty">Không tìm thấy tiến trình khớp từ khóa.</td></tr>` : pagedRows.map((m) => {
                const okBurst = m.executedOnGantt === m.burst;
                const isMaxW = m.waiting === res.maxWaiting && m.waiting > 0;
                return `
                  <tr class="${isMaxW ? 'is-max-wait' : ''}">
                    <th scope="row">
                      <span class="pid-cell"><i class="dot" style="background:${getProcessColor(m.inputIndex).fill}"></i>${escHtml(m.pid)}</span>
                    </th>
                    <td data-label="Arrival">${m.arrival}</td>
                    <td data-label="Burst">${m.burst}</td>
                    <td data-label="FirstRun">${m.firstRun}</td>
                    <td data-label="Completion">${m.completion}</td>
                    <td data-label="Turnaround">${m.turnaround}</td>
                    <td data-label="Waiting" class="${isMaxW ? 'cell-highlight' : ''}">${m.waiting}${isMaxW ? ' (max)' : ''}</td>
                    <td data-label="Response">${m.response}</td>
                    <td data-label="Gantt == Burst" class="${okBurst ? 'cell-pass' : 'cell-fail'}">${m.executedOnGantt} / ${m.burst} ${okBurst ? '✓' : '✕'}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>

        ${totalPages > 1 ? `
        <div class="table-pager">
          <span>Hiển thị ${(safePage - 1) * pageSize + 1}–${Math.min(safePage * pageSize, rows.length)} / ${rows.length} tiến trình</span>
          <div class="pager-btns">
            <button type="button" class="btn-control" data-page="${safePage - 1}" ${safePage <= 1 ? 'disabled' : ''}>← Trước</button>
            <span class="pager-num">Trang ${safePage} / ${totalPages}</span>
            <button type="button" class="btn-control" data-page="${safePage + 1}" ${safePage >= totalPages ? 'disabled' : ''}>Sau →</button>
          </div>
        </div>` : ''}
      </div>
    `;

    container.querySelectorAll('[data-table-algo]').forEach((btn) => {
      btn.addEventListener('click', () => { state.tableAlgo = btn.dataset.tableAlgo; state.tablePage = 1; callbacks.rerender('none'); });
    });

    const searchInput = container.querySelector('#pid-filter-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        state.tableQuery = e.target.value;
        state.tablePage = 1;
        callbacks.rerender('none');
        const fresh = container.querySelector('#pid-filter-input');
        if (fresh) {
          fresh.focus();
          fresh.setSelectionRange(fresh.value.length, fresh.value.length);
        }
      });
    }

    container.querySelectorAll('[data-sort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.sort;
        if (state.tableSortKey === key) state.tableSortDir = -(state.tableSortDir || 1);
        else { state.tableSortKey = key; state.tableSortDir = 1; }
        callbacks.rerender('none');
      });
    });

    container.querySelectorAll('[data-page]').forEach((btn) => {
      btn.addEventListener('click', () => { state.tablePage = Number(btn.dataset.page); callbacks.rerender('none'); });
    });
  }

  const CHART_VIEWS = [
    { id: 'gantt', shortTitle: 'Gantt', title: 'Biểu đồ Gantt — 3 Thuật toán (FCFS · Round Robin · RR-HRRN)' },
    { id: 'compare', shortTitle: 'So sánh', title: 'Biểu đồ So sánh Chỉ số 3 Thuật toán' },
    { id: 'quantum', shortTitle: 'Đa lượng tử', title: 'Biểu đồ Đánh giá Ảnh hưởng Lượng tử thời gian q' },
    { id: 'delta', shortTitle: 'Tác động', title: 'Biểu đồ Tác động FCFS → Round Robin & RR-HRRN' },
    { id: 'table', shortTitle: 'Bảng & Xác minh', title: 'Bảng Chi tiết Tiến trình & Xác minh Bất biến' }
  ];

  root.CPUSim = root.CPUSim || {};
  root.CPUSim.Charts = {
    CHART_VIEWS,
    ALGO_COLORS,
    getProcessColor,
    escHtml,
    fmtFixed,
    syncGanttPlayback,
    renderGanttChart,
    renderComparisonChart,
    renderMultiQuantumChart,
    renderProcessDeltaChart,
    renderMetricsTable
  };
})(window);
