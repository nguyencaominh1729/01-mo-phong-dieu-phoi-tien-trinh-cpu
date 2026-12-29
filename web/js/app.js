// Main Controller for CPU Process Scheduling Presentation Web App (v8)
// Unified 3-Tab Architecture: Thuyết minh (5-chapter deck) | Biểu đồ (Merged Presets + Custom Input) | Lịch sử
// 60fps in-place rAF playback, instant Pause/Resume, memoized simulations, zero-overflow Light & Dark themes.
(function (root) {
  'use strict';

  const STORAGE_KEY = 'cpu_sched_presentation_history_v2';
  const CUSTOM_DATA_KEY = 'cpu_sched_custom_datasets_v1';
  const THEME_KEY = 'cpu_sched_theme';
  const TAB_ORDER = { guide: 0, charts: 1, history: 2 };

  const Scheduler = root.CPUSim.Scheduler;
  const Charts = root.CPUSim.Charts;
  const PRESETS = root.CPUSim.PRESET_DATASETS;

  const appState = {
    activeTab: 'guide',
    guide: {
      chapterIdx: 0,
      benchBuilt: false
    },
    stage: {
      sourceKind: 'preset', // 'preset' | 'custom'
      presetId: 'sample',
      customId: 'seed-demo',
      sidebarMode: 'data',  // 'data' | 'input'
      dataSubtab: 'presets', // 'presets' | 'custom'
      quantum: 2,
      defaultQuantum: 2,
      chartIndex: 0,
      showRaw: false,
      invalidGroupOpen: true,
      chartState: {},
      playRaf: null,
      cacheKey: null,
      cachedParsed: null,
      cachedSim: null,
      cachedExpCheck: null
    },
    editor: {
      editorMode: 'table',
      rows: [
        { pid: 'L1', arrival: 0, burst: 14 },
        { pid: 'S1', arrival: 1, burst: 2 },
        { pid: 'S2', arrival: 2, burst: 3 },
        { pid: 'M1', arrival: 4, burst: 6 },
        { pid: 'S3', arrival: 6, burst: 2 }
      ],
      rawText: '',
      savedDatasets: []
    },
    history: {
      items: [],
      filter: 'all',
      selectedIds: []
    }
  };

  function $(id) {
    return document.getElementById(id);
  }

  function showToast(msg) {
    const region = $('toast-region');
    if (!region) return;
    const item = document.createElement('div');
    item.className = 'toast-item';
    item.textContent = msg;
    region.appendChild(item);
    setTimeout(() => item.remove(), 2800);
  }

  function formatTimestamp(ts) {
    const d = new Date(ts);
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())} · ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  }

  function stopPlayback() {
    if (appState.stage.playRaf) {
      cancelAnimationFrame(appState.stage.playRaf);
      appState.stage.playRaf = null;
    }
    if (appState.stage.chartState.ganttView) {
      appState.stage.chartState.ganttView.playing = false;
    }
  }

  function getPresetById(id) {
    return PRESETS.find((d) => d.id === id) || PRESETS[0];
  }

  function getCustomById(id) {
    return appState.editor.savedDatasets.find((d) => d.id === id) || appState.editor.savedDatasets[0] || null;
  }

  function triggerPanelAnim(el, animClass) {
    if (!el) return;
    el.classList.remove('anim-forward', 'anim-backward');
    if (!animClass || animClass === 'none') return;
    void el.offsetWidth;
    el.classList.add(animClass);
  }

  // ============================================================================
  // LIGHT / DARK THEME ENGINE
  // ============================================================================
  function getSystemScheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function applyTheme(storedValue) {
    const resolved = storedValue === 'dark' || storedValue === 'light' ? storedValue : getSystemScheme();
    document.documentElement.dataset.theme = resolved;
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
      meta.content = storedValue === 'dark' || storedValue === 'light' ? storedValue : 'light dark';
    }
    const btn = $('btn-theme-toggle');
    if (btn) {
      const nextLabel = resolved === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối';
      btn.setAttribute('aria-label', nextLabel);
      btn.setAttribute('title', nextLabel);
    }
  }

  function initTheme() {
    let stored = null;
    try { stored = localStorage.getItem(THEME_KEY); } catch (_) {}
    applyTheme(stored);

    const btn = $('btn-theme-toggle');
    if (btn) {
      btn.addEventListener('click', () => {
        const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
        const next = current === 'dark' ? 'light' : 'dark';
        try { localStorage.setItem(THEME_KEY, next); } catch (_) {}
        applyTheme(next);
        showToast(next === 'dark' ? 'Đã chuyển sang giao diện tối.' : 'Đã chuyển sang giao diện sáng.');
      });
    }

    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        let saved = null;
        try { saved = localStorage.getItem(THEME_KEY); } catch (_) {}
        if (!saved) applyTheme(null);
      });
    }
  }

  // ============================================================================
  // HERO-BANNER DUAL-LAYER SLIDE ENGINE (GPU-Only, Zero Blur Jank)
  // ============================================================================
  function mountIntoHeroViewport(viewportId, bodyId, animMode, renderFn) {
    const viewport = $(viewportId);
    if (!viewport) return;

    const currentSlide = viewport.querySelector('.chart-slide.is-current');
    const shouldAnimate =
      animMode &&
      animMode !== 'none' &&
      currentSlide &&
      currentSlide.innerHTML.trim().length > 0;

    if (!shouldAnimate) {
      viewport.querySelectorAll('.chart-slide:not(.is-current)').forEach((n) => n.remove());
      let target = currentSlide;
      if (!target) {
        target = document.createElement('div');
        target.className = 'chart-slide is-current sleek-scroll';
        target.id = bodyId;
        viewport.appendChild(target);
      }
      target.className = 'chart-slide is-current sleek-scroll';
      target.id = bodyId;
      renderFn(target);
      return;
    }

    viewport.querySelectorAll('.chart-slide:not(.is-current)').forEach((n) => n.remove());

    const exitClass = animMode === 'next' ? 'is-exiting-next' : animMode === 'prev' ? 'is-exiting-prev' : 'is-exiting-fade';
    const enterClass = animMode === 'next' ? 'is-entering-next' : animMode === 'prev' ? 'is-entering-prev' : 'is-entering-fade';

    currentSlide.removeAttribute('id');
    currentSlide.setAttribute('aria-hidden', 'true');
    currentSlide.className = `chart-slide sleek-scroll ${exitClass}`;

    const nextSlide = document.createElement('div');
    nextSlide.id = bodyId;
    nextSlide.className = `chart-slide is-current sleek-scroll ${enterClass}`;
    renderFn(nextSlide);
    viewport.appendChild(nextSlide);

    const cleanupOld = (e) => {
      if (e && e.target !== currentSlide) return;
      if (currentSlide.parentNode) currentSlide.remove();
    };
    currentSlide.addEventListener('animationend', cleanupOld);
    setTimeout(() => cleanupOld(), 460);

    const cleanupEnter = (e) => {
      if (e && e.target !== nextSlide) return;
      nextSlide.classList.remove(enterClass);
    };
    nextSlide.addEventListener('animationend', cleanupEnter);
    setTimeout(() => cleanupEnter(), 460);
  }

  // ============================================================================
  // SPRING-GLIDING 3-PILL TOP NAVIGATION (Thuyết minh | Biểu đồ | Lịch sử)
  // ============================================================================
  function updatePillGlider(instant) {
    const tablist = $('main-pill-tablist');
    const glider = $('pill-glider');
    if (!tablist || !glider) return;

    const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
    const activeTab = tabs.find((t) => t.getAttribute('aria-selected') === 'true');
    if (!activeTab) return;

    const firstTop = tabs[0].offsetTop;
    const wrapped = tabs.some((t) => Math.abs(t.offsetTop - firstTop) > 6);
    tablist.classList.toggle('is-wrapped', wrapped);
    if (wrapped) {
      glider.style.width = '0px';
      glider.style.transform = 'none';
      glider.classList.remove('is-ready');
      return;
    }

    if (instant) glider.classList.add('no-anim');
    glider.style.width = `${activeTab.offsetWidth}px`;
    glider.style.transform = `translate3d(${activeTab.offsetLeft}px, 0, 0)`;
    glider.classList.add('is-ready');
    if (instant) {
      void glider.offsetWidth;
      glider.classList.remove('no-anim');
    }
  }

  function activateTab(tabKey, focusTab) {
    const prevKey = appState.activeTab;
    const direction = TAB_ORDER[tabKey] >= TAB_ORDER[prevKey] ? 'anim-forward' : 'anim-backward';
    const changed = prevKey !== tabKey;
    appState.activeTab = tabKey;

    if (changed) stopPlayback();

    const tabs = document.querySelectorAll('[role="tab"][data-tab]');
    tabs.forEach((btn) => {
      const selected = btn.dataset.tab === tabKey;
      btn.setAttribute('aria-selected', String(selected));
      btn.tabIndex = selected ? 0 : -1;
      if (selected && focusTab) btn.focus();
    });
    updatePillGlider(false);

    ['guide', 'charts', 'history'].forEach((k) => {
      const panel = $(`panel-${k}`);
      if (!panel) return;
      const isShow = k === tabKey;
      panel.hidden = !isShow;
      if (isShow && changed) triggerPanelAnim(panel, direction);
    });

    if (tabKey === 'guide') {
      buildGuideBenchmarkTable();
      requestAnimationFrame(() => updateGuideGlider(true));
    } else if (tabKey === 'charts') {
      renderUnifiedStage('none');
    } else if (tabKey === 'history') {
      renderHistoryTab();
    }
  }

  // ============================================================================
  // TAB 1: FULL-PAGE 4-SLIDE THUYẾT TRÌNH DECK
  // ============================================================================
  const GUIDE_CHAPTER_TITLES = [
    'Đề bài & Quy ước',
    'Kiến trúc C++ & CTDL',
    '3 Thuật toán & RR-HRRN',
    'Benchmark & Đánh giá'
  ];

  function buildGuideBenchmarkTable() {
    if (appState.guide.benchBuilt) return;
    const tbody = $('guide-bench-tbody');
    if (!tbody) return;
    const validPresets = PRESETS.filter((d) => d.group !== 'invalid');
    tbody.innerHTML = validPresets.map((ds) => {
      const parsed = Scheduler.parseDatasetText(ds.raw);
      if (!parsed.ok) return '';
      const sim = Scheduler.runAllAlgorithms(parsed.processes, parsed.quantum);
      const minWT = Math.min(sim.fcfs.avgWaiting, sim.rr.avgWaiting, sim.rrhrrn.avgWaiting);
      const clsF = Math.abs(sim.fcfs.avgWaiting - minWT) < 1e-9 ? ' class="num is-best-cell"' : ' class="num"';
      const clsR = Math.abs(sim.rr.avgWaiting - minWT) < 1e-9 ? ' class="num is-best-cell"' : ' class="num"';
      const clsI = Math.abs(sim.rrhrrn.avgWaiting - minWT) < 1e-9 ? ' class="num is-best-cell"' : ' class="num"';

      let deltaStr = '0.0%';
      let deltaCls = 'num';
      if (sim.rr.avgWaiting > 0) {
        const pct = ((sim.rrhrrn.avgWaiting - sim.rr.avgWaiting) / sim.rr.avgWaiting) * 100;
        deltaStr = `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
        if (pct < -0.5) deltaCls = 'num bench-delta-win';
      }

      return `
        <tr>
          <td><strong><code>${Charts.escHtml(ds.name)}</code></strong><span class="bench-ds-sub">${Charts.escHtml(ds.tag)}</span></td>
          <td class="num">${parsed.processes.length}</td>
          <td class="num">${parsed.quantum}</td>
          <td${clsF}>${Charts.fmtFixed(sim.fcfs.avgWaiting, 3)}</td>
          <td${clsR}>${Charts.fmtFixed(sim.rr.avgWaiting, 3)}</td>
          <td${clsI}>${Charts.fmtFixed(sim.rrhrrn.avgWaiting, 3)}</td>
          <td class="${deltaCls}">${deltaStr}</td>
          <td class="num">${sim.rr.maxWaiting} / <strong>${sim.rrhrrn.maxWaiting}</strong></td>
          <td class="num">${sim.rr.contextSwitches} / <strong>${sim.rrhrrn.contextSwitches}</strong></td>
          <td><button type="button" class="bench-jump-btn" data-guide-jump-ds="${Charts.escHtml(ds.id)}">Xem ↗</button></td>
        </tr>
      `;
    }).join('');
    appState.guide.benchBuilt = true;
  }

  function updateGuideGlider(instant) {
    const dock = $('guide-tabs-dock');
    const glider = $('guide-tab-glider');
    if (!dock || !glider) return;

    const tabs = Array.from(dock.querySelectorAll('.guide-tab[data-guide-tab]'));
    const activeTab = tabs.find((t) => t.getAttribute('aria-selected') === 'true');
    if (!activeTab) return;

    const firstTop = tabs[0].offsetTop;
    const wrapped = tabs.some((t) => Math.abs(t.offsetTop - firstTop) > 6);
    dock.classList.toggle('is-wrapped', wrapped);
    if (wrapped || activeTab.offsetWidth === 0) {
      glider.style.width = '0px';
      glider.style.transform = 'none';
      glider.classList.remove('is-ready');
      return;
    }

    if (instant) glider.classList.add('no-anim');
    glider.style.width = `${activeTab.offsetWidth}px`;
    glider.style.transform = `translate3d(${activeTab.offsetLeft}px, 0, 0)`;
    glider.classList.add('is-ready');
    if (instant) {
      void glider.offsetWidth;
      glider.classList.remove('no-anim');
    }
  }

  function activateGuideChapter(idx, focusTab, opts) {
    const prevIdx = appState.guide.chapterIdx;
    const clamped = Math.max(0, Math.min(GUIDE_CHAPTER_TITLES.length - 1, idx));
    const changed = clamped !== prevIdx && !(opts && opts.instant);
    const direction = clamped >= prevIdx ? 'anim-forward' : 'anim-backward';
    appState.guide.chapterIdx = clamped;
    if (clamped === 3) buildGuideBenchmarkTable();

    const panel = $('panel-guide');
    if (!panel) return;
    panel.querySelectorAll('.guide-tab[data-guide-tab]').forEach((t) => {
      const active = Number(t.dataset.guideTab) === clamped;
      t.setAttribute('aria-selected', String(active));
      t.tabIndex = active ? 0 : -1;
      if (active && focusTab) t.focus();
    });
    updateGuideGlider(Boolean(opts && opts.instant));

    panel.querySelectorAll('.guide-pane[data-guide-pane]').forEach((pane) => {
      const isShow = Number(pane.dataset.guidePane) === clamped;
      pane.hidden = !isShow;
      if (isShow && changed) triggerPanelAnim(pane, direction);
    });

    const counter = $('guide-step-counter');
    if (counter) counter.textContent = `Phần ${clamped + 1} / ${GUIDE_CHAPTER_TITLES.length} · ${GUIDE_CHAPTER_TITLES[clamped]}`;
    const prevBtn = $('btn-guide-prev');
    const nextBtn = $('btn-guide-next');
    if (prevBtn) prevBtn.disabled = clamped === 0;
    if (nextBtn) nextBtn.disabled = clamped === GUIDE_CHAPTER_TITLES.length - 1;
  }

  // ============================================================================
  // SUMMARY LEDGER (FULL WIDTH, ZERO HORIZONTAL SCROLL) & INSIGHTS
  // ============================================================================
  function renderSummaryLedger(container, sim) {
    const algos = [
      { name: 'FCFS', color: Charts.ALGO_COLORS.fcfs, res: sim.fcfs },
      { name: `Round Robin (q=${sim.quantum})`, color: Charts.ALGO_COLORS.rr, res: sim.rr },
      { name: `RR-HRRN (q=${sim.quantum})`, color: Charts.ALGO_COLORS.rrhrrn, res: sim.rrhrrn }
    ];

    const minWT = Math.min(...algos.map((a) => a.res.avgWaiting));
    const minRT = Math.min(...algos.map((a) => a.res.avgResponse));
    const minTAT = Math.min(...algos.map((a) => a.res.avgTurnaround));
    const minSw = Math.min(...algos.map((a) => a.res.contextSwitches));
    const cell = (val, best, digits) => {
      const txt = digits === 0 ? String(val) : Charts.fmtFixed(val, digits);
      return Math.abs(val - best) < 1e-9 ? `<span class="ledger-best">${txt}</span>` : txt;
    };

    container.innerHTML = `
      <div class="ledger-table-wrap" tabindex="0" role="region" aria-label="Bảng tổng hợp chỉ số 3 thuật toán">
        <table class="ledger-table">
          <thead>
            <tr>
              <th>Thuật toán</th>
              <th>Avg WT</th>
              <th>Avg RT</th>
              <th>Avg TAT</th>
              <th>Max WT (PID)</th>
              <th>Switches</th>
            </tr>
          </thead>
          <tbody>
            ${algos.map((a) => `
              <tr>
                <td><span class="ledger-algo"><i class="dot" style="background:${a.color}"></i>${Charts.escHtml(a.name)}</span></td>
                <td data-label="Avg WT">${cell(a.res.avgWaiting, minWT, 3)}</td>
                <td data-label="Avg RT">${cell(a.res.avgResponse, minRT, 3)}</td>
                <td data-label="Avg TAT">${cell(a.res.avgTurnaround, minTAT, 3)}</td>
                <td data-label="Max WT (PID)">${a.res.maxWaiting} (${Charts.escHtml(a.res.maxWaitingPid)})</td>
                <td data-label="Switches">${cell(a.res.contextSwitches, minSw, 0)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderInsightList(container, sim, datasetMeta) {
    const bullets = Scheduler.generateAnalysis(sim, datasetMeta);
    container.innerHTML = bullets
      .map((b) => `<li class="insight-item is-${b.kind}">${Charts.escHtml(b.text)}</li>`)
      .join('');
  }

  // ============================================================================
  // UNIFIED CHART CAROUSEL DISPATCHER + 60FPS PLAYBACK LOOP
  // ============================================================================
  function renderChartIntoStage(sim, processes, activeQ, expectedCheck, animMode) {
    const s = appState.stage;
    const views = Charts.CHART_VIEWS;
    const idx = ((s.chartIndex % views.length) + views.length) % views.length;
    s.chartIndex = idx;
    const view = views[idx];

    $('preset-chart-index').textContent = `${idx + 1} / ${views.length}`;
    $('preset-chart-title').textContent = view.title;

    const jumpTo = (nextIdx) => {
      if (nextIdx === s.chartIndex) return;
      const dir = nextIdx > s.chartIndex ? 'next' : 'prev';
      stopPlayback();
      s.chartIndex = nextIdx;
      renderUnifiedStage(dir);
    };

    const pillsEl = $('preset-chart-pills');
    pillsEl.innerHTML = views
      .map((v, i) => `<button type="button" class="chart-jump-btn${i === idx ? ' is-active' : ''}" data-chart-idx="${i}">${i + 1}. ${Charts.escHtml(v.shortTitle)}</button>`)
      .join('');
    pillsEl.querySelectorAll('[data-chart-idx]').forEach((btn) => {
      btn.addEventListener('click', () => jumpTo(Number(btn.dataset.chartIdx)));
    });

    const dotsEl = $('preset-stage-dots');
    if (dotsEl) {
      dotsEl.classList.remove('is-inactive');
      dotsEl.innerHTML = views
        .map((v, i) => `<button type="button" class="stage-dot${i === idx ? ' is-active' : ''}" data-dot-idx="${i}" title="${i + 1}. ${Charts.escHtml(v.shortTitle)}" tabindex="-1"></button>`)
        .join('');
      dotsEl.querySelectorAll('[data-dot-idx]').forEach((btn) => {
        btn.addEventListener('click', () => jumpTo(Number(btn.dataset.dotIdx)));
      });
    }

    const tags = [];
    const allValid = sim.fcfs.valid && sim.rr.valid && sim.rrhrrn.valid;
    tags.push(`<span class="status-tag ${allValid ? 'is-pass' : 'is-fail'}">${allValid ? 'verifySchedule: ĐẠT' : 'LỖI XÁC MINH'}</span>`);
    if (expectedCheck && expectedCheck.applicable) {
      tags.push(`<span class="status-tag ${expectedCheck.matched ? 'is-pass' : 'is-fail'}">${expectedCheck.matched ? 'Khớp expected.csv ✓' : 'Lệch expected.csv'}</span>`);
    }
    $('preset-chart-status').innerHTML = tags.join('');

    const rerender = (dir) => {
      renderUnifiedStage(dir === undefined ? 'none' : dir);
    };

    const callbacks = {
      rerender,
      focusPidOnGantt: (pid) => {
        stopPlayback();
        if (!s.chartState.ganttView) s.chartState.ganttView = { makespan: -1, start: 0, span: 1, playTime: null, playing: false, selectedPid: pid };
        else s.chartState.ganttView.selectedPid = pid;
        s.chartIndex = 0;
        renderUnifiedStage('prev');
      },
      setQuantum: (newQ) => {
        stopPlayback();
        s.quantum = newQ;
        s.chartState.ganttView = null;
        renderUnifiedStage('fade');
      },
      togglePlay: (makespan, ganttContainer, currentSim) => {
        const gv = s.chartState.ganttView;
        if (!gv) return;
        if (gv.playing) {
          stopPlayback();
          Charts.syncGanttPlayback(ganttContainer, currentSim, gv);
          return;
        }
        if (gv.playTime === null || gv.playTime >= makespan) {
          gv.playTime = 0;
          if (gv.start > 0) {
            gv.start = 0;
            rerender('none');
            ganttContainer = $('preset-chart-body');
          }
        }
        gv.playing = true;
        Charts.syncGanttPlayback(ganttContainer, currentSim, gv);

        const durationSec = makespan <= 15 ? 3.8 : makespan <= 120 ? 5.2 : 7.0;
        const baseUnitsPerSec = makespan / durationSec;
        let lastFrame = performance.now();

        const stepFrame = (now) => {
          if (!gv.playing) return;
          const dt = Math.min(0.08, (now - lastFrame) / 1000);
          lastFrame = now;
          const speedMult = gv.speed || 1;
          gv.playTime = Math.min(makespan, gv.playTime + baseUnitsPerSec * speedMult * dt);

          if (gv.playTime > gv.start + gv.span * 0.94 && gv.start + gv.span < makespan) {
            gv.start = Math.min(makespan - gv.span, Math.round(gv.playTime - gv.span * 0.15));
            const liveBody = $('preset-chart-body');
            if (liveBody) {
              Charts.renderGanttChart(liveBody, currentSim, s.chartState, callbacks, { skipInnerAnim: true });
              ganttContainer = liveBody;
            }
          } else {
            Charts.syncGanttPlayback(ganttContainer, currentSim, gv);
          }

          if (gv.playTime >= makespan) {
            stopPlayback();
            Charts.syncGanttPlayback(ganttContainer, currentSim, gv);
            return;
          }
          s.playRaf = requestAnimationFrame(stepFrame);
        };
        s.playRaf = requestAnimationFrame(stepFrame);
      },
      stepEvent: (dir, eventTimes, ganttContainer, currentSim) => {
        stopPlayback();
        const gv = s.chartState.ganttView;
        if (!gv || !eventTimes || !eventTimes.length) return;
        let targetT;
        if (gv.playTime === null) {
          targetT = dir > 0 ? eventTimes[Math.min(1, eventTimes.length - 1)] : eventTimes[Math.max(0, eventTimes.length - 2)];
        } else if (dir > 0) {
          targetT = eventTimes.find((t) => t > gv.playTime + 1e-6);
          if (targetT === undefined) targetT = gv.makespan;
        } else {
          targetT = 0;
          for (let i = eventTimes.length - 1; i >= 0; i--) {
            if (eventTimes[i] < gv.playTime - 1e-6) {
              targetT = eventTimes[i];
              break;
            }
          }
        }
        gv.playTime = targetT;
        if (targetT < gv.start || targetT > gv.start + gv.span) {
          gv.start = Math.max(0, Math.min(gv.makespan - gv.span, Math.round(targetT - gv.span / 2)));
          rerender('none');
          return;
        }
        Charts.syncGanttPlayback(ganttContainer, currentSim, gv);
      },
      resetPlay: (ganttContainer, currentSim) => {
        stopPlayback();
        if (s.chartState.ganttView) s.chartState.ganttView.playTime = null;
        Charts.syncGanttPlayback(ganttContainer, currentSim, s.chartState.ganttView);
      },
      scrubTo: (t, ganttContainer, currentSim) => {
        stopPlayback();
        const gv = s.chartState.ganttView;
        if (!gv) return;
        gv.playTime = t;
        if (t < gv.start || t > gv.start + gv.span) {
          gv.start = Math.max(0, Math.min(gv.makespan - gv.span, Math.round(t - gv.span / 2)));
          rerender('none');
          return;
        }
        Charts.syncGanttPlayback(ganttContainer, currentSim, gv);
      }
    };

    const skipInnerAnim = animMode === 'none';

    mountIntoHeroViewport('preset-chart-viewport', 'preset-chart-body', animMode, (targetEl) => {
      if (idx === 0) {
        Charts.renderGanttChart(targetEl, sim, s.chartState, callbacks, { skipInnerAnim });
      } else if (idx === 1) {
        Charts.renderComparisonChart(targetEl, sim, s.chartState, callbacks);
      } else if (idx === 2) {
        Charts.renderMultiQuantumChart(targetEl, processes, activeQ, s.chartState, callbacks);
      } else if (idx === 3) {
        Charts.renderProcessDeltaChart(targetEl, sim, s.chartState, callbacks);
      } else {
        Charts.renderMetricsTable(targetEl, sim, s.chartState, callbacks);
      }
    });
  }

  // ============================================================================
  // TAB 2: UNIFIED BIỂU ĐỒ — SIDEBAR (Dữ liệu: Mẫu | Tự nhập & Nhập) + STAGE
  // ============================================================================
  function buildSeedCustomDataset() {
    const rows = [
      { pid: 'L1', arrival: 0, burst: 14 },
      { pid: 'S1', arrival: 1, burst: 2 },
      { pid: 'S2', arrival: 2, burst: 3 },
      { pid: 'M1', arrival: 4, burst: 6 },
      { pid: 'S3', arrival: 6, burst: 2 }
    ];
    return {
      id: 'seed-demo',
      name: 'demo_tu_nhap.txt',
      quantum: 3,
      n: rows.length,
      raw: Scheduler.formatDatasetText(rows, 3),
      createdAt: Date.now()
    };
  }

  function loadCustomDatasets() {
    try {
      const raw = localStorage.getItem(CUSTOM_DATA_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          appState.editor.savedDatasets = parsed;
          return;
        }
      }
    } catch (_) {}
    appState.editor.savedDatasets = [buildSeedCustomDataset()];
  }

  function saveCustomDatasetsStorage() {
    try {
      localStorage.setItem(CUSTOM_DATA_KEY, JSON.stringify(appState.editor.savedDatasets.slice(0, 40)));
    } catch (_) {}
  }

  function upsertCustomDataset({ name, quantum, raw, n }) {
    const existingIdx = appState.editor.savedDatasets.findIndex((d) => d.name === name && d.raw === raw);
    let item;
    if (existingIdx >= 0) {
      item = appState.editor.savedDatasets.splice(existingIdx, 1)[0];
      item.quantum = quantum;
      item.n = n;
      item.createdAt = Date.now();
      appState.editor.savedDatasets.unshift(item);
    } else {
      item = {
        id: `cd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        quantum,
        n,
        raw,
        createdAt: Date.now()
      };
      appState.editor.savedDatasets.unshift(item);
    }
    saveCustomDatasetsStorage();
    return item;
  }

  function switchSidebarMode(mode, focusTab) {
    const m = mode === 'input' ? 'input' : 'data';
    appState.stage.sidebarMode = m;
    const btnData = $('sidebar-mode-data');
    const btnInput = $('sidebar-mode-input');
    const paneData = $('sidebar-pane-data');
    const paneInput = $('sidebar-pane-input');

    if (btnData) {
      btnData.setAttribute('aria-selected', String(m === 'data'));
      btnData.tabIndex = m === 'data' ? 0 : -1;
      if (m === 'data' && focusTab) btnData.focus();
    }
    if (btnInput) {
      btnInput.setAttribute('aria-selected', String(m === 'input'));
      btnInput.tabIndex = m === 'input' ? 0 : -1;
      if (m === 'input' && focusTab) btnInput.focus();
    }
    if (paneData) paneData.hidden = m !== 'data';
    if (paneInput) paneInput.hidden = m !== 'input';
    if (m === 'data') renderUnifiedSidebar();
  }

  function switchDataSubtab(subtab, focusTab) {
    const sub = subtab === 'custom' ? 'custom' : 'presets';
    appState.stage.dataSubtab = sub;
    const btnPresets = $('data-subtab-presets');
    const btnCustom = $('data-subtab-custom');
    const panePresets = $('data-subpane-presets');
    const paneCustom = $('data-subpane-custom');

    if (btnPresets) {
      btnPresets.setAttribute('aria-selected', String(sub === 'presets'));
      btnPresets.tabIndex = sub === 'presets' ? 0 : -1;
      if (sub === 'presets' && focusTab) btnPresets.focus();
    }
    if (btnCustom) {
      btnCustom.setAttribute('aria-selected', String(sub === 'custom'));
      btnCustom.tabIndex = sub === 'custom' ? 0 : -1;
      if (sub === 'custom' && focusTab) btnCustom.focus();
    }
    if (panePresets) panePresets.hidden = sub !== 'presets';
    if (paneCustom) paneCustom.hidden = sub !== 'custom';
  }

  function renderUnifiedSidebar() {
    // 1. Sub-tab: Dữ liệu mẫu (16 files)
    const presetContainer = $('dataset-sidebar-list');
    const activePresetId = appState.stage.sourceKind === 'preset' ? appState.stage.presetId : null;

    const groups = [
      { key: 'official', title: 'Bộ chuẩn · 01_CPU', items: PRESETS.filter((d) => d.group === 'official') },
      { key: 'custom', title: 'Bộ kiểm thử mở rộng', items: PRESETS.filter((d) => d.group === 'custom') },
      { key: 'invalid', title: 'Ca dữ liệu lỗi (6)', items: PRESETS.filter((d) => d.group === 'invalid'), collapsible: true }
    ];

    if (presetContainer) {
      presetContainer.innerHTML = groups.map((g) => {
        const isOpen = g.collapsible ? appState.stage.invalidGroupOpen : true;
        const listHtml = `
          <ul class="dataset-list" ${isOpen ? '' : 'hidden'}>
            ${g.items.map((d) => {
              const parsed = Scheduler.parseDatasetText(d.raw);
              const pill = d.group === 'invalid' ? 'LỖI' : `n=${parsed.processes.length}`;
              const isActive = d.id === activePresetId;
              return `
                <li>
                  <button
                    type="button"
                    class="dataset-item-btn${isActive ? ' is-active' : ''}${d.group === 'invalid' ? ' is-invalid' : ''}"
                    data-dataset-id="${d.id}"
                    aria-current="${isActive ? 'true' : 'false'}"
                  >
                    <span class="ds-name-wrap">
                      <span class="ds-name">${Charts.escHtml(d.name)}</span>
                      <span class="ds-sub">${Charts.escHtml(d.tag)}</span>
                    </span>
                    <span class="ds-pill">${pill}</span>
                  </button>
                </li>
              `;
            }).join('')}
          </ul>
        `;

        if (g.collapsible) {
          return `
            <div class="dataset-group">
              <button type="button" class="dataset-group-toggle" data-toggle-invalid aria-expanded="${isOpen}">
                <span>${Charts.escHtml(g.title)}</span>
                <span>${isOpen ? '▾' : '▸'}</span>
              </button>
              ${listHtml}
            </div>
          `;
        }
        return `
          <div class="dataset-group">
            <p class="dataset-group-label">${Charts.escHtml(g.title)}</p>
            ${listHtml}
          </div>
        `;
      }).join('');

      presetContainer.querySelectorAll('[data-dataset-id]').forEach((btn) => {
        btn.addEventListener('click', () => selectPresetDataset(btn.dataset.datasetId));
      });
      const toggleBtn = presetContainer.querySelector('[data-toggle-invalid]');
      if (toggleBtn) {
        toggleBtn.addEventListener('click', () => {
          appState.stage.invalidGroupOpen = !appState.stage.invalidGroupOpen;
          renderUnifiedSidebar();
        });
      }
    }

    // 2. Sub-tab: Dữ liệu tự nhập
    const customContainer = $('custom-sidebar-list');
    const customItems = appState.editor.savedDatasets;
    const countBadge = $('custom-count-badge');
    if (countBadge) countBadge.textContent = String(customItems.length);
    const activeCustomId = appState.stage.sourceKind === 'custom' ? appState.stage.customId : null;

    if (customContainer) {
      customContainer.innerHTML = `
        <button type="button" class="btn-new-custom-inline" data-goto-input-mode>+ Nhập dữ liệu mới</button>
        ${customItems.length === 0 ? `
          <div class="custom-empty-data">
            <p>Chưa có dữ liệu tự nhập nào. Bấm <strong>+ Nhập dữ liệu mới</strong> hoặc chuyển sang mục <strong>Nhập</strong> để tạo bộ dữ liệu riêng.</p>
          </div>
        ` : `
          <ul class="dataset-list">
            ${customItems.map((d) => {
              const isActive = d.id === activeCustomId;
              return `
                <li class="custom-ds-row">
                  <button
                    type="button"
                    class="dataset-item-btn${isActive ? ' is-active' : ''}"
                    data-custom-ds-id="${Charts.escHtml(d.id)}"
                    aria-current="${isActive ? 'true' : 'false'}"
                  >
                    <span class="ds-name-wrap">
                      <span class="ds-name">${Charts.escHtml(d.name)}</span>
                      <span class="ds-sub">q = ${d.quantum} · Tự nhập</span>
                    </span>
                    <span class="ds-pill">n=${d.n}</span>
                  </button>
                  <button
                    type="button"
                    class="custom-ds-del"
                    data-custom-del-id="${Charts.escHtml(d.id)}"
                    aria-label="Xóa ${Charts.escHtml(d.name)}"
                    title="Xóa bộ dữ liệu tự nhập"
                  >✕</button>
                </li>
              `;
            }).join('')}
          </ul>
        `}
      `;

      const gotoInput = customContainer.querySelector('[data-goto-input-mode]');
      if (gotoInput) gotoInput.addEventListener('click', () => switchSidebarMode('input', false));

      customContainer.querySelectorAll('[data-custom-ds-id]').forEach((btn) => {
        btn.addEventListener('click', () => selectCustomDataset(btn.dataset.customDsId));
      });

      customContainer.querySelectorAll('[data-custom-del-id]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const delId = btn.dataset.customDelId;
          appState.editor.savedDatasets = appState.editor.savedDatasets.filter((x) => x.id !== delId);
          saveCustomDatasetsStorage();
          if (appState.stage.sourceKind === 'custom' && appState.stage.customId === delId) {
            if (appState.editor.savedDatasets.length > 0) {
              selectCustomDataset(appState.editor.savedDatasets[0].id);
            } else {
              selectPresetDataset('sample');
            }
          } else {
            renderUnifiedSidebar();
          }
          showToast('Đã xóa bộ dữ liệu khỏi danh sách tự nhập.');
        });
      });
    }
  }

  function getActiveDescriptor() {
    if (appState.stage.sourceKind === 'custom') {
      const cd = getCustomById(appState.stage.customId);
      if (cd) {
        return {
          kind: 'custom',
          id: cd.id,
          cacheId: `custom:${cd.id}:${cd.raw.length}`,
          name: cd.name,
          path: `Tự nhập / ${cd.name}`,
          tag: 'Dữ liệu tự nhập',
          group: 'custom_user',
          raw: cd.raw,
          note: '',
          presetObj: null
        };
      }
    }
    const ds = getPresetById(appState.stage.presetId);
    return {
      kind: 'preset',
      id: ds.id,
      cacheId: `preset:${ds.id}`,
      name: ds.name,
      path: ds.path,
      tag: ds.tag,
      group: ds.group,
      raw: ds.raw,
      note: ds.note || '',
      presetObj: ds
    };
  }

  function selectPresetDataset(id, customQ, opts) {
    stopPlayback();
    const ds = getPresetById(id);
    const parsed = Scheduler.parseDatasetText(ds.raw);
    appState.stage.sourceKind = 'preset';
    appState.stage.presetId = ds.id;
    appState.stage.defaultQuantum = parsed.ok ? parsed.quantum : 1;
    appState.stage.quantum = customQ && customQ > 0 ? customQ : appState.stage.defaultQuantum;
    appState.stage.chartState = {};
    if (!(opts && opts.keepSidebar)) {
      switchSidebarMode('data', false);
      switchDataSubtab('presets', false);
    }
    renderUnifiedSidebar();
    renderUnifiedStage((opts && opts.anim) || 'fade');
  }

  function selectCustomDataset(id, customQ, opts) {
    stopPlayback();
    const cd = getCustomById(id);
    if (!cd) {
      selectPresetDataset('sample');
      return;
    }
    const parsed = Scheduler.parseDatasetText(cd.raw);
    appState.stage.sourceKind = 'custom';
    appState.stage.customId = cd.id;
    appState.stage.defaultQuantum = parsed.ok ? parsed.quantum : 1;
    appState.stage.quantum = customQ && customQ > 0 ? customQ : appState.stage.defaultQuantum;
    appState.stage.chartState = {};
    if (!(opts && opts.keepSidebar)) {
      switchSidebarMode('data', false);
      switchDataSubtab('custom', false);
    }
    renderUnifiedSidebar();
    renderUnifiedStage((opts && opts.anim) || 'fade');
  }

  function renderUnifiedStage(animMode) {
    const desc = getActiveDescriptor();
    const sameParsed = appState.stage.cachedParsed && appState.stage.cachedParsed._cacheId === desc.cacheId;
    let parsed;
    if (sameParsed) {
      parsed = appState.stage.cachedParsed;
    } else {
      parsed = Scheduler.parseDatasetText(desc.raw);
      parsed._cacheId = desc.cacheId;
      appState.stage.cachedParsed = parsed;
      $('preset-dataset-name').textContent = desc.name;
      $('preset-raw-path').textContent = desc.path;
      $('preset-raw-code').textContent = desc.raw;
    }

    const qWrap = $('preset-quantum-wrap');
    const saveBtn = $('preset-save-history');
    const cloneBtn = $('btn-clone-to-custom');
    const evidenceGrid = $('preset-evidence-grid');
    const prevBtn = $('preset-prev-chart');
    const nextBtn = $('preset-next-chart');
    const dotsEl = $('preset-stage-dots');

    if (!parsed.ok) {
      appState.stage.cacheKey = `${desc.cacheId}:invalid`;
      appState.stage.cachedSim = null;
      qWrap.hidden = true;
      saveBtn.hidden = true;
      cloneBtn.hidden = false;
      evidenceGrid.hidden = true;
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      if (dotsEl) dotsEl.classList.add('is-inactive');

      $('preset-chart-pills').innerHTML = '';
      $('preset-chart-index').textContent = 'Kiểm thử lỗi';
      $('preset-chart-title').textContent = 'Phát hiện & Từ chối Dữ liệu Đầu vào Không hợp lệ';
      $('preset-chart-status').innerHTML = `<span class="status-tag is-fail">ĐÃ TỪ CHỐI ĐÚNG QUY ĐỊNH</span>`;
      $('preset-dataset-meta').textContent = `${desc.path} · Ca kiểm thử lỗi`;

      const rawLines = desc.raw.split('\n');
      mountIntoHeroViewport('preset-chart-viewport', 'preset-chart-body', animMode || 'fade', (targetEl) => {
        targetEl.innerHTML = `
          <div class="invalid-report">
            <div class="invalid-hero">
              <h4>✕ Hệ thống từ chối tệp <code>${Charts.escHtml(desc.name)}</code></h4>
              <p>${Charts.escHtml(parsed.error)}</p>
            </div>
            <div class="invalid-lines" aria-label="Nội dung tệp lỗi">
              ${rawLines.map((line, i) => {
                const ln = i + 1;
                const isErr = parsed.lineNo === ln;
                return `
                  <div class="invalid-line${isErr ? ' is-error-line' : ''}">
                    <span class="line-num">${ln}</span>
                    <span class="line-code">${Charts.escHtml(line)}${isErr ? '   ← Lỗi được phát hiện tại đây' : ''}</span>
                  </div>
                `;
              }).join('')}
            </div>
            <p class="invalid-explain">${Charts.escHtml(desc.note)} Bộ kiểm tra đầu vào trong <code>main.cpp</code> và trang web đều chặn lỗi trước khi chạy mô phỏng để bảo đảm tính đúng đắn.</p>
          </div>
        `;
      });
      return;
    }

    qWrap.hidden = false;
    saveBtn.hidden = false;
    cloneBtn.hidden = false;
    evidenceGrid.hidden = false;
    prevBtn.disabled = false;
    nextBtn.disabled = false;

    const activeQ = Math.max(1, Number(appState.stage.quantum) || parsed.quantum);
    appState.stage.quantum = activeQ;
    $('preset-q-input').value = activeQ;
    $('preset-q-reset').disabled = activeQ === parsed.quantum;

    const cacheKey = `${desc.cacheId}:${activeQ}`;
    const simChanged = appState.stage.cacheKey !== cacheKey || !appState.stage.cachedSim;
    let sim;
    let expCheck;
    if (simChanged) {
      sim = Scheduler.runAllAlgorithms(parsed.processes, activeQ);
      expCheck = desc.presetObj ? Scheduler.checkExpectedMatch(desc.presetObj, sim, activeQ) : { applicable: false };
      appState.stage.cacheKey = cacheKey;
      appState.stage.cachedSim = sim;
      appState.stage.cachedExpCheck = expCheck;

      const metaBits = [
        `n = ${parsed.processes.length} tiến trình`,
        `q = ${activeQ}${activeQ !== parsed.quantum ? ` (mặc định ${parsed.quantum})` : ''}`,
        desc.tag
      ];
      $('preset-dataset-meta').textContent = metaBits.join(' · ');
    } else {
      sim = appState.stage.cachedSim;
      expCheck = appState.stage.cachedExpCheck;
    }

    renderChartIntoStage(sim, parsed.processes, activeQ, expCheck, animMode);

    if (simChanged) {
      renderSummaryLedger($('preset-summary-ledger'), sim);
      renderInsightList($('preset-insight-list'), sim, desc.presetObj || { name: desc.name });
    }
  }

  // ============================================================================
  // EMBEDDED EDITOR (Mục "Nhập" bên trong Sidebar của Tab Biểu đồ)
  // ============================================================================
  function renderCustomTableRows() {
    const list = $('custom-rows-list');
    if (!list) return;
    list.innerHTML = appState.editor.rows.map((r, idx) => `
      <div class="proc-row" data-row-idx="${idx}">
        <input type="text" class="proc-input" data-field="pid" value="${Charts.escHtml(r.pid)}" required aria-label="Mã tiến trình dòng ${idx + 1}" placeholder="P${idx + 1}">
        <input type="number" class="proc-input" data-field="arrival" value="${Charts.escHtml(r.arrival)}" min="0" step="1" required aria-label="Thời điểm đến dòng ${idx + 1}">
        <input type="number" class="proc-input" data-field="burst" value="${Charts.escHtml(r.burst)}" min="1" step="1" required aria-label="Thời lượng chạy dòng ${idx + 1}">
        <button type="button" class="btn-del-row" data-del-row="${idx}" aria-label="Xóa dòng ${idx + 1}" title="Xóa tiến trình">✕</button>
      </div>
    `).join('');

    list.querySelectorAll('.proc-input').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        const rowIdx = Number(e.target.closest('.proc-row').dataset.rowIdx);
        const field = e.target.dataset.field;
        appState.editor.rows[rowIdx][field] = e.target.value;
      });
    });

    list.querySelectorAll('[data-del-row]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.delRow);
        if (appState.editor.rows.length <= 1) {
          showCustomError('Cần giữ lại ít nhất 1 tiến trình trong danh sách.');
          return;
        }
        appState.editor.rows.splice(idx, 1);
        renderCustomTableRows();
      });
    });
  }

  function showCustomError(msg) {
    const box = $('custom-error-box');
    if (!box) return;
    if (!msg) {
      box.hidden = true;
      box.textContent = '';
    } else {
      box.hidden = false;
      box.textContent = `Lỗi dữ liệu: ${msg}`;
    }
  }

  function syncTableToText() {
    const qVal = $('custom-quantum').value;
    const q = qVal !== '' ? qVal : 2;
    const lines = [`${appState.editor.rows.length} ${q}`];
    appState.editor.rows.forEach((r) => {
      lines.push(`${String(r.pid).trim() || 'P?'} ${r.arrival} ${r.burst}`);
    });
    const txt = lines.join('\n');
    appState.editor.rawText = txt;
    $('custom-raw-textarea').value = txt;
  }

  function switchCustomEditorMode(mode) {
    if (mode === appState.editor.editorMode) return;
    if (mode === 'text') {
      syncTableToText();
    } else {
      const parsed = Scheduler.parseDatasetText($('custom-raw-textarea').value);
      if (parsed.ok) {
        appState.editor.rows = parsed.processes.map((p) => ({ pid: p.pid, arrival: p.arrival, burst: p.burst }));
        $('custom-quantum').value = parsed.quantum;
        renderCustomTableRows();
      }
    }
    appState.editor.editorMode = mode;
    $('mode-btn-table').classList.toggle('is-active', mode === 'table');
    $('mode-btn-text').classList.toggle('is-active', mode === 'text');
    $('editor-mode-table').hidden = mode !== 'table';
    $('editor-mode-text').hidden = mode !== 'text';
  }

  function getValidatedCustomInput() {
    const name = ($('custom-name').value || '').trim() || 'du_lieu_tu_nhap.txt';
    if (appState.editor.editorMode === 'text') {
      const raw = $('custom-raw-textarea').value;
      const parsed = Scheduler.parseDatasetText(raw);
      if (!parsed.ok) return { ok: false, error: parsed.error };
      $('custom-quantum').value = parsed.quantum;
      appState.editor.rows = parsed.processes.map((p) => ({ pid: p.pid, arrival: p.arrival, burst: p.burst }));
      return {
        ok: true,
        name,
        processes: parsed.processes,
        quantum: parsed.quantum,
        raw: Scheduler.formatDatasetText(parsed.processes, parsed.quantum)
      };
    }
    const qVal = $('custom-quantum').value;
    const checked = Scheduler.validateProcessesAndQuantum(appState.editor.rows, qVal);
    if (!checked.ok) return { ok: false, error: checked.error };
    return {
      ok: true,
      name,
      processes: checked.processes,
      quantum: checked.quantum,
      raw: Scheduler.formatDatasetText(checked.processes, checked.quantum)
    };
  }

  function runCustomFromEditor(saveToLists) {
    stopPlayback();
    const validated = getValidatedCustomInput();
    if (!validated.ok) {
      showCustomError(validated.error);
      return false;
    }

    showCustomError('');
    appState.editor.rawText = validated.raw;
    $('custom-raw-textarea').value = validated.raw;

    const saved = upsertCustomDataset({
      name: validated.name,
      quantum: validated.quantum,
      raw: validated.raw,
      n: validated.processes.length
    });

    selectCustomDataset(saved.id, validated.quantum, { keepSidebar: true, anim: 'fade' });

    if (saveToLists && appState.stage.cachedSim) {
      addHistoryRecord({
        name: validated.name,
        source: 'custom',
        raw: validated.raw,
        quantum: validated.quantum,
        sim: appState.stage.cachedSim
      });
      showToast(`Đã vẽ biểu đồ và lưu "${validated.name}" vào Tự nhập & Lịch sử.`);
    }
    return true;
  }

  function applyQuickFill(kind) {
    showCustomError('');
    if (kind === 'mixed') {
      $('custom-name').value = 'ngan_dai_xen_ke.txt';
      $('custom-quantum').value = 3;
      appState.editor.rows = [
        { pid: 'L1', arrival: 0, burst: 18 },
        { pid: 'S1', arrival: 1, burst: 2 },
        { pid: 'S2', arrival: 2, burst: 1 },
        { pid: 'M1', arrival: 3, burst: 5 },
        { pid: 'L2', arrival: 4, burst: 16 },
        { pid: 'S3', arrival: 5, burst: 2 },
        { pid: 'S4', arrival: 6, burst: 2 }
      ];
      switchCustomEditorMode('table');
    } else if (kind === 'random6' || kind === 'random12') {
      const count = kind === 'random6' ? 6 : 12;
      const q = kind === 'random6' ? 3 : 4;
      $('custom-name').value = `ngau_nhien_${count}.txt`;
      $('custom-quantum').value = q;
      const rows = [];
      let arr = 0;
      for (let i = 1; i <= count; i++) {
        if (i > 1) arr += Math.floor(Math.random() * 3);
        const burst = i % 3 === 1 ? 10 + Math.floor(Math.random() * 14) : 1 + Math.floor(Math.random() * 5);
        rows.push({ pid: `P${i}`, arrival: arr, burst });
      }
      appState.editor.rows = rows;
      switchCustomEditorMode('table');
    } else if (kind === 'error-demo') {
      $('custom-name').value = 'thu_nghiem_loi.txt';
      $('custom-quantum').value = 0;
      appState.editor.rows = [
        { pid: 'P1', arrival: 0, burst: 5 },
        { pid: 'P1', arrival: -2, burst: 0 }
      ];
      renderCustomTableRows();
      syncTableToText();
      runCustomFromEditor(false);
      return;
    }
    renderCustomTableRows();
    syncTableToText();
    runCustomFromEditor(false);
  }

  // ============================================================================
  // TAB 3: CLEAN HISTORY PERSISTENCE & SIDE-BY-SIDE COMPARISON
  // ============================================================================
  function buildSampleBenchmarkHistory() {
    const seedIds = ['sample', 'interleaved', 'equal_burst'];
    const now = Date.now();
    return seedIds.map((id, i) => {
      const ds = getPresetById(id);
      const parsed = Scheduler.parseDatasetText(ds.raw);
      const sim = Scheduler.runAllAlgorithms(parsed.processes, parsed.quantum);
      return {
        id: `bench-${id}-${now}-${i}`,
        name: ds.name,
        source: 'preset',
        presetId: ds.id,
        raw: ds.raw,
        n: parsed.processes.length,
        quantum: parsed.quantum,
        createdAt: now - (seedIds.length - i) * 60000,
        summary: {
          fcfsWT: sim.fcfs.avgWaiting,
          rrWT: sim.rr.avgWaiting,
          impWT: sim.rrhrrn.avgWaiting,
          fcfsRT: sim.fcfs.avgResponse,
          rrRT: sim.rr.avgResponse,
          impRT: sim.rrhrrn.avgResponse,
          maxR: sim.rr.maxWaiting,
          maxI: sim.rrhrrn.maxWaiting,
          swR: sim.rr.contextSwitches,
          swI: sim.rrhrrn.contextSwitches
        }
      };
    });
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          appState.history.items = parsed;
          return;
        }
      }
    } catch (_) {}
    appState.history.items = [];
  }

  function saveHistoryStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(appState.history.items.slice(0, 60)));
    } catch (_) {}
  }

  function addHistoryRecord({ name, source, presetId, raw, quantum, sim }) {
    const rec = {
      id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      source,
      presetId: presetId || null,
      raw,
      n: sim.processCount,
      quantum,
      createdAt: Date.now(),
      summary: {
        fcfsWT: sim.fcfs.avgWaiting,
        rrWT: sim.rr.avgWaiting,
        impWT: sim.rrhrrn.avgWaiting,
        fcfsRT: sim.fcfs.avgResponse,
        rrRT: sim.rr.avgResponse,
        impRT: sim.rrhrrn.avgResponse,
        maxR: sim.rr.maxWaiting,
        maxI: sim.rrhrrn.maxWaiting,
        swR: sim.rr.contextSwitches,
        swI: sim.rrhrrn.contextSwitches
      }
    };
    appState.history.items.unshift(rec);
    saveHistoryStorage();
    if (appState.activeTab === 'history') renderHistoryTab();
  }

  function openHistoryRecord(rec) {
    if (rec.source === 'preset' && rec.presetId) {
      activateTab('charts', false);
      selectPresetDataset(rec.presetId, rec.quantum);
      showToast(`Đã mở lại "${rec.name}" (q=${rec.quantum}).`);
      return;
    }
    const parsed = Scheduler.parseDatasetText(rec.raw);
    if (!parsed.ok) {
      showToast('Không thể đọc dữ liệu bản ghi lịch sử này.');
      return;
    }
    const saved = upsertCustomDataset({
      name: rec.name,
      quantum: rec.quantum,
      raw: rec.raw,
      n: parsed.processes.length
    });
    $('custom-name').value = rec.name;
    $('custom-quantum').value = rec.quantum;
    appState.editor.rows = parsed.processes.map((p) => ({ pid: p.pid, arrival: p.arrival, burst: p.burst }));
    appState.editor.rawText = rec.raw;
    $('custom-raw-textarea').value = rec.raw;
    renderCustomTableRows();

    activateTab('charts', false);
    selectCustomDataset(saved.id, rec.quantum);
    showToast(`Đã nạp lại "${rec.name}" (q=${rec.quantum}) vào Biểu đồ.`);
  }

  function renderHistoryCompare() {
    const panel = $('history-compare-panel');
    const selected = appState.history.selectedIds
      .map((id) => appState.history.items.find((x) => x.id === id))
      .filter(Boolean);

    if (selected.length < 2) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;

    const minImpWT = Math.min(...selected.map((r) => r.summary.impWT));
    panel.innerHTML = `
      <div class="compare-head">
        <h3>Đối chiếu trực tiếp ${selected.length} lần mô phỏng đã chọn</h3>
        <button type="button" class="btn-ghost-sm" id="btn-clear-compare">Bỏ chọn tất cả</button>
      </div>
      <div class="ledger-table-wrap">
        <table class="ledger-table">
          <thead>
            <tr>
              <th>Tên bộ dữ liệu</th>
              <th>n / q</th>
              <th>FCFS WT</th>
              <th>RR WT</th>
              <th>RR-HRRN WT</th>
              <th>RR-HRRN RT</th>
              <th>Max WT (RR / Imp)</th>
              <th>Switches (RR / Imp)</th>
            </tr>
          </thead>
          <tbody>
            ${selected.map((r) => `
              <tr>
                <td><strong>${Charts.escHtml(r.name)}</strong></td>
                <td>${r.n} / q=${r.quantum}</td>
                <td>${r.summary.fcfsWT.toFixed(3)}</td>
                <td>${r.summary.rrWT.toFixed(3)}</td>
                <td>${Math.abs(r.summary.impWT - minImpWT) < 1e-9 ? `<span class="ledger-best">${r.summary.impWT.toFixed(3)}</span>` : r.summary.impWT.toFixed(3)}</td>
                <td>${r.summary.impRT.toFixed(3)}</td>
                <td>${r.summary.maxR} / <strong>${r.summary.maxI}</strong></td>
                <td>${r.summary.swR} / <strong>${r.summary.swI}</strong></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    $('btn-clear-compare').addEventListener('click', () => {
      appState.history.selectedIds = [];
      renderHistoryTab();
    });
  }

  function renderHistoryTab() {
    const list = $('history-list');
    const filter = appState.history.filter;
    const filtered = appState.history.items.filter((r) => filter === 'all' || r.source === filter);

    renderHistoryCompare();

    if (filtered.length === 0) {
      list.innerHTML = `
        <div class="history-empty">
          <p><strong>Chưa có bản ghi lịch sử nào${filter !== 'all' ? ' thuộc nhóm lọc này' : ''}.</strong></p>
          <p>Hãy bấm <strong>+ Lưu lịch sử</strong> hoặc <strong>Vẽ biểu đồ</strong> ở tab <em>Biểu đồ</em> để lưu các lần mô phỏng phục vụ đối chiếu.</p>
          ${appState.history.items.length === 0 ? `
          <button type="button" class="btn-outline-sm" id="btn-load-bench-history">
            + Nạp 3 mẫu tiêu biểu để so sánh nhanh
          </button>` : ''}
        </div>
      `;
      const seedBtn = $('btn-load-bench-history');
      if (seedBtn) {
        seedBtn.addEventListener('click', () => {
          appState.history.items = buildSampleBenchmarkHistory();
          saveHistoryStorage();
          renderHistoryTab();
          showToast('Đã nạp 3 bộ dữ liệu tiêu biểu (sample, interleaved, equal_burst) vào Lịch sử.');
        });
      }
      return;
    }

    list.innerHTML = filtered.map((rec) => {
      const checked = appState.history.selectedIds.includes(rec.id);
      const badgeCls = rec.source === 'custom' ? 'is-custom' : 'is-preset';
      const badgeLbl = rec.source === 'custom' ? 'Tự nhập' : 'Dữ liệu mẫu';
      return `
        <article class="history-card${checked ? ' is-selected' : ''}" data-card-id="${rec.id}">
          <label class="history-check-wrap" title="Chọn để đối chiếu">
            <input type="checkbox" class="history-check" data-select-id="${rec.id}" ${checked ? 'checked' : ''} aria-label="Chọn ${Charts.escHtml(rec.name)} để đối chiếu">
          </label>
          <div class="history-card-main">
            <div class="history-card-top">
              <strong class="history-name">${Charts.escHtml(rec.name)}</strong>
              <span class="history-source-tag ${badgeCls}">${badgeLbl}</span>
            </div>
            <div class="history-meta">
              <span>n = ${rec.n} tiến trình</span>
              <span>q = ${rec.quantum}</span>
              <span>${formatTimestamp(rec.createdAt)}</span>
            </div>
          </div>
          <div class="history-metrics">
            <div class="h-metric">
              <span class="h-metric-label">FCFS Avg WT</span>
              <span class="h-metric-val">${rec.summary.fcfsWT.toFixed(2)}</span>
            </div>
            <div class="h-metric">
              <span class="h-metric-label">RR Avg WT</span>
              <span class="h-metric-val">${rec.summary.rrWT.toFixed(2)}</span>
            </div>
            <div class="h-metric">
              <span class="h-metric-label">RR-HRRN Avg WT</span>
              <span class="h-metric-val is-imp">${rec.summary.impWT.toFixed(2)}</span>
            </div>
          </div>
          <div class="history-card-actions">
            <button type="button" class="btn-outline-sm" data-open-history="${rec.id}">Mở biểu đồ</button>
            <button type="button" class="btn-del-row" data-delete-history="${rec.id}" aria-label="Xóa bản ghi ${Charts.escHtml(rec.name)}" title="Xóa bản ghi">✕</button>
          </div>
        </article>
      `;
    }).join('');

    list.querySelectorAll('[data-open-history]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rec = appState.history.items.find((x) => x.id === btn.dataset.openHistory);
        if (rec) openHistoryRecord(rec);
      });
    });

    list.querySelectorAll('[data-delete-history]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.deleteHistory;
        appState.history.items = appState.history.items.filter((x) => x.id !== id);
        appState.history.selectedIds = appState.history.selectedIds.filter((x) => x !== id);
        saveHistoryStorage();
        renderHistoryTab();
        showToast('Đã xóa bản ghi khỏi lịch sử.');
      });
    });

    list.querySelectorAll('[data-select-id]').forEach((cb) => {
      cb.addEventListener('change', (e) => {
        const id = cb.dataset.selectId;
        const card = cb.closest('.history-card');
        if (e.target.checked) {
          if (appState.history.selectedIds.length >= 4) {
            e.target.checked = false;
            showToast('Chỉ nên đối chiếu tối đa 4 lần chạy cùng lúc.');
            return;
          }
          if (!appState.history.selectedIds.includes(id)) appState.history.selectedIds.push(id);
          if (card) card.classList.add('is-selected');
        } else {
          appState.history.selectedIds = appState.history.selectedIds.filter((x) => x !== id);
          if (card) card.classList.remove('is-selected');
        }
        renderHistoryCompare();
      });
    });
  }

  // ============================================================================
  // INIT & EVENT WIRING
  // ============================================================================
  function init() {
    initTheme();
    loadHistory();
    loadCustomDatasets();

    // Top 3-pill navigation: Thuyết minh | Biểu đồ | Lịch sử
    const tabs = Array.from(document.querySelectorAll('[role="tab"][data-tab]'));
    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => activateTab(tab.dataset.tab, false));
      tab.addEventListener('keydown', (e) => {
        let nextIdx = null;
        if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
        else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = tabs.length - 1;
        if (nextIdx !== null) {
          e.preventDefault();
          activateTab(tabs[nextIdx].dataset.tab, true);
        }
      });
    });

    // Global arrow-key chart stepping when on Tab "Biểu đồ"
    document.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.getAttribute('role') === 'tab')) {
        return;
      }
      if (appState.activeTab === 'charts') {
        const desc = getActiveDescriptor();
        if (desc.group === 'invalid') return;
        if (e.key === 'ArrowLeft') {
          stopPlayback();
          appState.stage.chartIndex--;
          renderUnifiedStage('prev');
        } else if (e.key === 'ArrowRight') {
          stopPlayback();
          appState.stage.chartIndex++;
          renderUnifiedStage('next');
        }
      }
    });

    // TAB 1: THUYẾT TRÌNH 4-SLIDE DECK CONTROLS
    const guidePanel = $('panel-guide');
    const gTabs = Array.from(guidePanel.querySelectorAll('.guide-tab[data-guide-tab]'));
    gTabs.forEach((t) => {
      const tIdx = Number(t.dataset.guideTab);
      t.addEventListener('click', () => activateGuideChapter(tIdx, false));
      t.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          activateGuideChapter((tIdx + 1) % GUIDE_CHAPTER_TITLES.length, true);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          activateGuideChapter((tIdx - 1 + GUIDE_CHAPTER_TITLES.length) % GUIDE_CHAPTER_TITLES.length, true);
        } else if (e.key === 'Home') {
          e.preventDefault();
          activateGuideChapter(0, true);
        } else if (e.key === 'End') {
          e.preventDefault();
          activateGuideChapter(GUIDE_CHAPTER_TITLES.length - 1, true);
        }
      });
    });

    $('btn-guide-prev').addEventListener('click', () => activateGuideChapter(appState.guide.chapterIdx - 1, false));
    $('btn-guide-next').addEventListener('click', () => activateGuideChapter(appState.guide.chapterIdx + 1, false));

    guidePanel.addEventListener('click', (e) => {
      const jumpBtn = e.target.closest('[data-guide-jump-ds]');
      if (jumpBtn) {
        const dsId = jumpBtn.dataset.guideJumpDs;
        const ds = getPresetById(dsId);
        activateTab('charts', false);
        appState.stage.chartIndex = 0;
        selectPresetDataset(ds.id);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        showToast(`Đang trình diễn "${ds.name}" trên Biểu đồ.`);
      }
    });

    // TAB 2: UNIFIED BIỂU ĐỒ — SIDEBAR SWITCHERS & STAGE CONTROLS
    const modeBtns = Array.from(document.querySelectorAll('[data-sidebar-mode]'));
    modeBtns.forEach((btn, idx) => {
      btn.addEventListener('click', () => switchSidebarMode(btn.dataset.sidebarMode, false));
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const next = modeBtns[(idx + 1) % modeBtns.length];
          switchSidebarMode(next.dataset.sidebarMode, true);
        }
      });
    });

    const subtabBtns = Array.from(document.querySelectorAll('[data-data-subtab]'));
    subtabBtns.forEach((btn, idx) => {
      btn.addEventListener('click', () => switchDataSubtab(btn.dataset.dataSubtab, false));
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const next = subtabBtns[(idx + 1) % subtabBtns.length];
          switchDataSubtab(next.dataset.dataSubtab, true);
        }
      });
    });

    $('preset-prev-chart').addEventListener('click', () => {
      stopPlayback();
      appState.stage.chartIndex--;
      renderUnifiedStage('prev');
    });
    $('preset-next-chart').addEventListener('click', () => {
      stopPlayback();
      appState.stage.chartIndex++;
      renderUnifiedStage('next');
    });

    const applyStageQ = (val) => {
      const n = Math.max(1, Math.min(1000, Math.round(Number(val) || 1)));
      stopPlayback();
      appState.stage.quantum = n;
      appState.stage.chartState.ganttView = null;
      renderUnifiedStage('fade');
    };
    $('preset-q-dec').addEventListener('click', () => applyStageQ(appState.stage.quantum - 1));
    $('preset-q-inc').addEventListener('click', () => applyStageQ(appState.stage.quantum + 1));
    $('preset-q-input').addEventListener('change', (e) => applyStageQ(e.target.value));
    $('preset-q-reset').addEventListener('click', () => applyStageQ(appState.stage.defaultQuantum));

    $('preset-save-history').addEventListener('click', () => {
      const desc = getActiveDescriptor();
      const parsed = Scheduler.parseDatasetText(desc.raw);
      if (!parsed.ok) return;
      const sim = Scheduler.runAllAlgorithms(parsed.processes, appState.stage.quantum);
      addHistoryRecord({
        name: desc.name,
        source: desc.kind === 'custom' ? 'custom' : 'preset',
        presetId: desc.kind === 'preset' ? desc.id : null,
        raw: Scheduler.formatDatasetText(parsed.processes, appState.stage.quantum),
        quantum: appState.stage.quantum,
        sim
      });
      showToast(`Đã lưu "${desc.name}" (q=${appState.stage.quantum}) vào Lịch sử.`);
    });

    $('btn-toggle-raw-file').addEventListener('click', () => {
      appState.stage.showRaw = !appState.stage.showRaw;
      $('preset-raw-drawer').hidden = !appState.stage.showRaw;
      $('btn-toggle-raw-file').setAttribute('aria-expanded', String(appState.stage.showRaw));
      $('btn-toggle-raw-file').textContent = appState.stage.showRaw ? 'Ẩn tệp gốc' : 'Xem tệp gốc';
    });

    $('btn-clone-to-custom').addEventListener('click', () => {
      const desc = getActiveDescriptor();
      const parsed = Scheduler.parseDatasetText(desc.raw);
      switchSidebarMode('input', false);
      $('custom-name').value = desc.kind === 'preset' ? `copy_${desc.name}` : desc.name;
      if (parsed.ok) {
        $('custom-quantum').value = appState.stage.quantum;
        appState.editor.rows = parsed.processes.map((p) => ({ pid: p.pid, arrival: p.arrival, burst: p.burst }));
        renderCustomTableRows();
        syncTableToText();
        switchCustomEditorMode('table');
        showCustomError('');
      } else {
        $('custom-raw-textarea').value = desc.raw;
        switchCustomEditorMode('text');
        showCustomError('');
      }
      showToast(`Đã nạp "${desc.name}" vào mục Nhập để chỉnh sửa.`);
    });

    // Embedded Editor Controls
    renderCustomTableRows();
    syncTableToText();

    $('mode-btn-table').addEventListener('click', () => switchCustomEditorMode('table'));
    $('mode-btn-text').addEventListener('click', () => switchCustomEditorMode('text'));

    $('btn-add-proc-row').addEventListener('click', () => {
      const nextNum = appState.editor.rows.length + 1;
      const lastArr = appState.editor.rows.length ? Number(appState.editor.rows[appState.editor.rows.length - 1].arrival) || 0 : 0;
      appState.editor.rows.push({ pid: `P${nextNum}`, arrival: lastArr + 1, burst: 4 });
      renderCustomTableRows();
    });

    document.querySelectorAll('[data-quick-fill]').forEach((btn) => {
      btn.addEventListener('click', () => applyQuickFill(btn.dataset.quickFill));
    });

    $('custom-file-input').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        $('custom-name').value = file.name;
        $('custom-raw-textarea').value = String(reader.result || '').trim();
        switchCustomEditorMode('text');
        runCustomFromEditor(true);
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    $('custom-form').addEventListener('submit', (e) => {
      e.preventDefault();
      runCustomFromEditor(true);
    });

    $('btn-download-txt').addEventListener('click', () => {
      const validated = getValidatedCustomInput();
      if (!validated.ok) {
        showCustomError(validated.error);
        return;
      }
      const blob = new Blob([validated.raw + '\n'], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = validated.name.endsWith('.txt') ? validated.name : `${validated.name}.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(`Đã tải xuống tệp "${a.download}" chuẩn định dạng main.cpp.`);
    });

    // TAB 3: HISTORY CONTROLS
    document.querySelectorAll('[data-history-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        appState.history.filter = btn.dataset.historyFilter;
        document.querySelectorAll('[data-history-filter]').forEach((b) => b.classList.toggle('is-active', b === btn));
        renderHistoryTab();
      });
    });

    $('btn-clear-history').addEventListener('click', () => {
      if (appState.history.items.length === 0) return;
      appState.history.items = [];
      appState.history.selectedIds = [];
      saveHistoryStorage();
      renderHistoryTab();
      showToast('Đã xóa toàn bộ lịch sử mô phỏng.');
    });

    // ResizeObserver for spring-gliding top pills & Thuyết trình chapter pills
    const tablist = $('main-pill-tablist');
    const guideDock = $('guide-tabs-dock');
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        updatePillGlider(true);
        updateGuideGlider(true);
      });
      if (tablist) ro.observe(tablist);
      if (guideDock) ro.observe(guideDock);
    }
    window.addEventListener('resize', () => {
      updatePillGlider(true);
      updateGuideGlider(true);
    }, { passive: true });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        updatePillGlider(true);
        updateGuideGlider(true);
      });
    }

    // Keyboard ← / → slide navigation on Thuyết trình tab (when not typing in a field)
    document.addEventListener('keydown', (e) => {
      if (appState.activeTab !== 'guide') return;
      const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.target && e.target.closest && e.target.closest('[role="tablist"]')) return;
      if (e.key === 'ArrowRight' && appState.guide.chapterIdx < GUIDE_CHAPTER_TITLES.length - 1) {
        e.preventDefault();
        activateGuideChapter(appState.guide.chapterIdx + 1, false);
      } else if (e.key === 'ArrowLeft' && appState.guide.chapterIdx > 0) {
        e.preventDefault();
        activateGuideChapter(appState.guide.chapterIdx - 1, false);
      }
    });

    // Initialize Guide Chapter 1 + Pre-build Unified Stage silently so switching to Biểu đồ is instant
    activateGuideChapter(0, false, { instant: true });
    buildGuideBenchmarkTable();
    selectPresetDataset('sample', null, { anim: 'none' });
    activateTab('guide', false);
    requestAnimationFrame(() => {
      updatePillGlider(true);
      updateGuideGlider(true);
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
