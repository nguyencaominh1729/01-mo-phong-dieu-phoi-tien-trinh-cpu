// Main Controller for CPU Process Scheduling Presentation Web App (v4)
// Smooth 60fps rAF playback with instant Pause/Resume, Light/Dark theme engine,
// Cinema Hero-Banner dual-layer transitions, and clean localStorage history.
(function (root) {
  'use strict';

  const STORAGE_KEY = 'cpu_sched_presentation_history_v2';
  const CUSTOM_DATA_KEY = 'cpu_sched_custom_datasets_v1';
  const THEME_KEY = 'cpu_sched_theme';
  const TAB_ORDER = { presets: 0, custom: 1, history: 2 };

  const Scheduler = root.CPUSim.Scheduler;
  const Charts = root.CPUSim.Charts;
  const PRESETS = root.CPUSim.PRESET_DATASETS;

  const appState = {
    activeTab: 'presets',
    preset: {
      datasetId: 'sample',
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
    custom: {
      name: 'demo_tu_nhap.txt',
      quantum: 3,
      leftPanel: 'input', // 'data' | 'input'
      editorMode: 'table',
      rows: [
        { pid: 'L1', arrival: 0, burst: 14 },
        { pid: 'S1', arrival: 1, burst: 2 },
        { pid: 'S2', arrival: 2, burst: 3 },
        { pid: 'M1', arrival: 4, burst: 6 },
        { pid: 'S3', arrival: 6, burst: 2 }
      ],
      rawText: '',
      savedDatasets: [],
      activeSourceKey: 'custom:seed-demo',
      activeSim: null,
      activeProcesses: null,
      activeName: 'demo_tu_nhap.txt',
      activeQuantum: 3,
      chartIndex: 0,
      chartState: {},
      playRaf: null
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

  function stopPlayback(scopeKey) {
    const s = appState[scopeKey];
    if (s.playRaf) {
      cancelAnimationFrame(s.playRaf);
      s.playRaf = null;
    }
    if (s.chartState.ganttView) {
      s.chartState.ganttView.playing = false;
    }
  }

  function getPresetById(id) {
    return PRESETS.find((d) => d.id === id) || PRESETS[0];
  }

  function triggerPanelAnim(el, animClass) {
    if (!el) return;
    el.classList.remove('anim-forward', 'anim-backward');
    if (!animClass || animClass === 'none') return;
    void el.offsetWidth;
    el.classList.add(animClass);
  }

  // ============================================================================
  // LIGHT / DARK THEME ENGINE (Modern Web Guidance color-scheme + data-theme)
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
    try {
      stored = localStorage.getItem(THEME_KEY);
    } catch (_) {}
    applyTheme(stored);

    const btn = $('btn-theme-toggle');
    if (btn) {
      btn.addEventListener('click', () => {
        const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
        const target = current === 'dark' ? 'light' : 'dark';
        const sys = getSystemScheme();
        try {
          if (target === sys) localStorage.removeItem(THEME_KEY);
          else localStorage.setItem(THEME_KEY, target);
        } catch (_) {}
        applyTheme(target === sys ? null : target);
      });
    }

    window.addEventListener('storage', (e) => {
      if (e.key === THEME_KEY) applyTheme(e.newValue);
    });

    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const onSysChange = () => {
        let curStored = null;
        try { curStored = localStorage.getItem(THEME_KEY); } catch (_) {}
        if (!curStored) applyTheme(null);
      };
      if (mq.addEventListener) mq.addEventListener('change', onSysChange);
    }
  }

  // ============================================================================
  // CINEMA HERO-BANNER DUAL-LAYER SLIDE ENGINE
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
  // SPRING-GLIDING 3-PILL INDICATOR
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
      requestAnimationFrame(() => glider.classList.remove('no-anim'));
    }
  }

  // ============================================================================
  // SUMMARY LEDGER & INSIGHTS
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
  // CHART CAROUSEL DISPATCHER + SMOOTH 60FPS PLAYBACK LOOP
  // ============================================================================
  function renderChartIntoStage(scopeKey, viewportId, bodyId, dotsId, titleEl, indexEl, pillsEl, statusEl, sim, processes, activeQ, expectedCheck, animMode) {
    const s = appState[scopeKey];
    const views = Charts.CHART_VIEWS;
    const idx = ((s.chartIndex % views.length) + views.length) % views.length;
    s.chartIndex = idx;
    const view = views[idx];

    indexEl.textContent = `${idx + 1} / ${views.length}`;
    titleEl.textContent = view.title;

    const jumpTo = (nextIdx) => {
      if (nextIdx === s.chartIndex) return;
      const dir = nextIdx > s.chartIndex ? 'next' : 'prev';
      stopPlayback(scopeKey);
      s.chartIndex = nextIdx;
      if (scopeKey === 'preset') renderPresetStage(dir);
      else renderCustomStage(dir);
    };

    pillsEl.innerHTML = views
      .map((v, i) => `<button type="button" class="chart-jump-btn${i === idx ? ' is-active' : ''}" data-chart-idx="${i}">${i + 1}. ${Charts.escHtml(v.shortTitle)}</button>`)
      .join('');
    pillsEl.querySelectorAll('[data-chart-idx]').forEach((btn) => {
      btn.addEventListener('click', () => jumpTo(Number(btn.dataset.chartIdx)));
    });

    const dotsEl = $(dotsId);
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
    statusEl.innerHTML = tags.join('');

    const rerender = (dir) => {
      const anim = dir === undefined ? 'none' : dir;
      if (scopeKey === 'preset') renderPresetStage(anim);
      else renderCustomStage(anim);
    };

    const callbacks = {
      rerender,
      focusPidOnGantt: (pid) => {
        stopPlayback(scopeKey);
        if (!s.chartState.ganttView) s.chartState.ganttView = { makespan: -1, start: 0, span: 1, playTime: null, playing: false, selectedPid: pid };
        else s.chartState.ganttView.selectedPid = pid;
        s.chartIndex = 0;
        if (scopeKey === 'preset') renderPresetStage('prev');
        else renderCustomStage('prev');
      },
      setQuantum: (newQ) => {
        stopPlayback(scopeKey);
        if (scopeKey === 'preset') {
          appState.preset.quantum = newQ;
          appState.preset.chartState.ganttView = null;
          renderPresetStage('fade');
        } else {
          appState.custom.quantum = newQ;
          $('custom-quantum').value = newQ;
          runCustomSimulation(false);
        }
      },
      // 60FPS IN-PLACE rAF PLAYBACK (NEVER rebuilds button DOM => Pause works on 1st click!)
      togglePlay: (makespan, ganttContainer, currentSim) => {
        const gv = s.chartState.ganttView;
        if (!gv) return;
        if (gv.playing) {
          stopPlayback(scopeKey);
          Charts.syncGanttPlayback(ganttContainer, currentSim, gv);
          return;
        }
        if (gv.playTime === null || gv.playTime >= makespan) {
          gv.playTime = 0;
          if (gv.start > 0) {
            gv.start = 0;
            rerender('none');
            ganttContainer = $(bodyId);
          }
        }
        gv.playing = true;
        Charts.syncGanttPlayback(ganttContainer, currentSim, gv);

        // Smooth total sweep duration scaled live by speed selector (0.5x / 1x / 2x)
        const durationSec = makespan <= 15 ? 3.8 : makespan <= 120 ? 5.2 : 7.0;
        const baseUnitsPerSec = makespan / durationSec;
        let lastFrame = performance.now();

        const stepFrame = (now) => {
          if (!gv.playing) return;
          const dt = Math.min(0.08, (now - lastFrame) / 1000);
          lastFrame = now;
          const speedMult = gv.speed || 1;
          gv.playTime = Math.min(makespan, gv.playTime + baseUnitsPerSec * speedMult * dt);

          // Auto-pan only when window overflows on huge datasets
          if (gv.playTime > gv.start + gv.span * 0.94 && gv.start + gv.span < makespan) {
            gv.start = Math.min(makespan - gv.span, Math.round(gv.playTime - gv.span * 0.15));
            const liveBody = $(bodyId);
            if (liveBody) {
              Charts.renderGanttChart(liveBody, currentSim, s.chartState, callbacks, { skipInnerAnim: true });
              ganttContainer = liveBody;
            }
          } else {
            Charts.syncGanttPlayback(ganttContainer, currentSim, gv);
          }

          if (gv.playTime >= makespan) {
            stopPlayback(scopeKey);
            Charts.syncGanttPlayback(ganttContainer, currentSim, gv);
            return;
          }
          s.playRaf = requestAnimationFrame(stepFrame);
        };
        s.playRaf = requestAnimationFrame(stepFrame);
      },
      stepEvent: (dir, eventTimes, ganttContainer, currentSim) => {
        stopPlayback(scopeKey);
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
        stopPlayback(scopeKey);
        if (s.chartState.ganttView) s.chartState.ganttView.playTime = null;
        Charts.syncGanttPlayback(ganttContainer, currentSim, s.chartState.ganttView);
      },
      scrubTo: (t, ganttContainer, currentSim) => {
        stopPlayback(scopeKey);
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

    mountIntoHeroViewport(viewportId, bodyId, animMode, (targetEl) => {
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
  // TAB 1: PRESET DATASETS
  // ============================================================================
  function renderSidebar() {
    const container = $('dataset-sidebar-list');
    const mobileSel = $('mobile-dataset-select');
    const activeId = appState.preset.datasetId;

    const groups = [
      { key: 'official', title: 'Bộ chuẩn · 01_CPU', items: PRESETS.filter((d) => d.group === 'official') },
      { key: 'custom', title: 'Bộ kiểm thử mở rộng', items: PRESETS.filter((d) => d.group === 'custom') },
      { key: 'invalid', title: 'Ca dữ liệu lỗi (6)', items: PRESETS.filter((d) => d.group === 'invalid'), collapsible: true }
    ];

    container.innerHTML = groups.map((g) => {
      const isOpen = g.collapsible ? appState.preset.invalidGroupOpen : true;
      const listHtml = `
        <ul class="dataset-list" ${isOpen ? '' : 'hidden'}>
          ${g.items.map((d) => {
            const parsed = Scheduler.parseDatasetText(d.raw);
            const pill = d.group === 'invalid' ? 'LỖI' : `n=${parsed.processes.length}`;
            const isActive = d.id === activeId;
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

    container.querySelectorAll('[data-dataset-id]').forEach((btn) => {
      btn.addEventListener('click', () => selectPresetDataset(btn.dataset.datasetId));
    });
    const toggleBtn = container.querySelector('[data-toggle-invalid]');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        appState.preset.invalidGroupOpen = !appState.preset.invalidGroupOpen;
        renderSidebar();
      });
    }

    mobileSel.innerHTML = groups.map((g) => `
      <optgroup label="${Charts.escHtml(g.title)}">
        ${g.items.map((d) => `<option value="${d.id}" ${d.id === activeId ? 'selected' : ''}>${Charts.escHtml(d.name)} — ${Charts.escHtml(d.tag)}</option>`).join('')}
      </optgroup>
    `).join('');
  }

  function selectPresetDataset(id, customQ) {
    stopPlayback('preset');
    const ds = getPresetById(id);
    const parsed = Scheduler.parseDatasetText(ds.raw);
    appState.preset.datasetId = ds.id;
    appState.preset.defaultQuantum = parsed.ok ? parsed.quantum : 1;
    appState.preset.quantum = customQ && customQ > 0 ? customQ : appState.preset.defaultQuantum;
    appState.preset.chartState = {};
    renderSidebar();
    renderPresetStage('fade');
  }

  function renderPresetStage(animMode) {
    const ds = getPresetById(appState.preset.datasetId);
    const sameDsParsed = appState.preset.cachedParsed && appState.preset.cachedParsed._dsId === ds.id;
    let parsed;
    if (sameDsParsed) {
      parsed = appState.preset.cachedParsed;
    } else {
      parsed = Scheduler.parseDatasetText(ds.raw);
      parsed._dsId = ds.id;
      appState.preset.cachedParsed = parsed;
      $('preset-dataset-name').textContent = ds.name;
      $('preset-raw-path').textContent = ds.path;
      $('preset-raw-code').textContent = ds.raw;
    }

    const qWrap = $('preset-quantum-wrap');
    const saveBtn = $('preset-save-history');
    const cloneBtn = $('btn-clone-to-custom');
    const evidenceGrid = $('preset-evidence-grid');
    const prevBtn = $('preset-prev-chart');
    const nextBtn = $('preset-next-chart');
    const dotsEl = $('preset-stage-dots');

    if (!parsed.ok) {
      appState.preset.cacheKey = `${ds.id}:invalid`;
      appState.preset.cachedSim = null;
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
      $('preset-dataset-meta').textContent = `${ds.path} · Ca kiểm thử lỗi`;

      const rawLines = ds.raw.split('\n');
      mountIntoHeroViewport('preset-chart-viewport', 'preset-chart-body', animMode || 'fade', (targetEl) => {
        targetEl.innerHTML = `
          <div class="invalid-report">
            <div class="invalid-hero">
              <h4>✕ Hệ thống từ chối tệp <code>${Charts.escHtml(ds.name)}</code></h4>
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
            <p class="invalid-explain">${Charts.escHtml(ds.note)} Bộ kiểm tra đầu vào trong <code>main.cpp</code> và trang web đều chặn lỗi trước khi chạy mô phỏng để bảo đảm tính đúng đắn.</p>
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

    const activeQ = Math.max(1, Number(appState.preset.quantum) || parsed.quantum);
    appState.preset.quantum = activeQ;
    $('preset-q-input').value = activeQ;
    $('preset-q-reset').disabled = activeQ === parsed.quantum;

    const cacheKey = `${ds.id}:${activeQ}`;
    const simChanged = appState.preset.cacheKey !== cacheKey || !appState.preset.cachedSim;
    let sim;
    let expCheck;
    if (simChanged) {
      sim = Scheduler.runAllAlgorithms(parsed.processes, activeQ);
      expCheck = Scheduler.checkExpectedMatch(ds, sim, activeQ);
      appState.preset.cacheKey = cacheKey;
      appState.preset.cachedSim = sim;
      appState.preset.cachedExpCheck = expCheck;

      const metaBits = [
        `n = ${parsed.processes.length} tiến trình`,
        `q = ${activeQ}${activeQ !== parsed.quantum ? ` (mặc định ${parsed.quantum})` : ''}`,
        ds.tag
      ];
      $('preset-dataset-meta').textContent = metaBits.join(' · ');
    } else {
      sim = appState.preset.cachedSim;
      expCheck = appState.preset.cachedExpCheck;
    }

    renderChartIntoStage(
      'preset',
      'preset-chart-viewport',
      'preset-chart-body',
      'preset-stage-dots',
      $('preset-chart-title'),
      $('preset-chart-index'),
      $('preset-chart-pills'),
      $('preset-chart-status'),
      sim,
      parsed.processes,
      activeQ,
      expCheck,
      animMode
    );

    if (simChanged) {
      renderSummaryLedger($('preset-summary-ledger'), sim);
      renderInsightList($('preset-insight-list'), sim, ds);
    }
  }

  // ============================================================================
  // TAB 2: CUSTOM INPUT & DATA SWITCHER (Dữ liệu | Nhập)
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
          appState.custom.savedDatasets = parsed;
          return;
        }
      }
    } catch (_) {}
    appState.custom.savedDatasets = [buildSeedCustomDataset()];
  }

  function saveCustomDatasetsStorage() {
    try {
      localStorage.setItem(CUSTOM_DATA_KEY, JSON.stringify(appState.custom.savedDatasets.slice(0, 40)));
    } catch (_) {}
  }

  function upsertCustomDataset({ name, quantum, raw, n }) {
    const existingIdx = appState.custom.savedDatasets.findIndex((d) => d.name === name && d.raw === raw);
    if (existingIdx >= 0) {
      const item = appState.custom.savedDatasets.splice(existingIdx, 1)[0];
      item.quantum = quantum;
      item.n = n;
      item.createdAt = Date.now();
      appState.custom.savedDatasets.unshift(item);
      appState.custom.activeSourceKey = `custom:${item.id}`;
    } else {
      const item = {
        id: `cd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        quantum,
        n,
        raw,
        createdAt: Date.now()
      };
      appState.custom.savedDatasets.unshift(item);
      appState.custom.activeSourceKey = `custom:${item.id}`;
    }
    saveCustomDatasetsStorage();
    renderCustomDataMenu();
  }

  function switchCustomLeftPanel(panel, focusTab) {
    const mode = panel === 'data' ? 'data' : 'input';
    appState.custom.leftPanel = mode;
    const btnData = $('custom-view-data-btn');
    const btnInput = $('custom-view-input-btn');
    const paneData = $('custom-pane-data');
    const paneInput = $('custom-pane-input');
    if (btnData) {
      btnData.setAttribute('aria-selected', String(mode === 'data'));
      btnData.tabIndex = mode === 'data' ? 0 : -1;
      if (mode === 'data' && focusTab) btnData.focus();
    }
    if (btnInput) {
      btnInput.setAttribute('aria-selected', String(mode === 'input'));
      btnInput.tabIndex = mode === 'input' ? 0 : -1;
      if (mode === 'input' && focusTab) btnInput.focus();
    }
    if (paneData) paneData.hidden = mode !== 'data';
    if (paneInput) paneInput.hidden = mode !== 'input';
    if (mode === 'data') renderCustomDataMenu();
  }

  function loadDatasetIntoCustom(item, sourceKey) {
    const parsed = Scheduler.parseDatasetText(item.raw);
    if (!parsed.ok) {
      showToast('Không thể đọc dữ liệu đã chọn.');
      return;
    }
    appState.custom.activeSourceKey = sourceKey;
    $('custom-name').value = item.name;
    $('custom-quantum').value = parsed.quantum;
    appState.custom.quantum = parsed.quantum;
    appState.custom.rows = parsed.processes.map((p) => ({ pid: p.pid, arrival: p.arrival, burst: p.burst }));
    appState.custom.rawText = item.raw;
    $('custom-raw-textarea').value = item.raw;
    renderCustomTableRows();
    runCustomSimulation(false);
    renderCustomDataMenu();
  }

  function renderCustomDataMenu() {
    const listEl = $('custom-data-list');
    const countEl = $('custom-data-count');
    if (!listEl) return;

    const customItems = appState.custom.savedDatasets;
    const builtinItems = PRESETS.filter((d) => d.group !== 'invalid');
    const activeKey = appState.custom.activeSourceKey;

    if (countEl) countEl.textContent = `${customItems.length + builtinItems.length} tệp`;

    const customGroupHtml = `
      <div class="dataset-group">
        <p class="dataset-group-label"><span>Dữ liệu tự nhập (${customItems.length})</span></p>
        ${customItems.length === 0 ? `
          <div class="custom-empty-data">
            <p>Chưa có bộ dữ liệu tự nhập nào. Chuyển sang mục <strong>Nhập</strong> rồi bấm <strong>Vẽ biểu đồ</strong> để lưu tại đây.</p>
            <button type="button" class="btn-outline-sm" data-goto-custom-input>Nhập dữ liệu mới →</button>
          </div>
        ` : `
          <ul class="dataset-list">
            ${customItems.map((d) => {
              const key = `custom:${d.id}`;
              const isActive = activeKey === key;
              return `
                <li class="custom-ds-row">
                  <button
                    type="button"
                    class="dataset-item-btn${isActive ? ' is-active' : ''}"
                    data-custom-pick-id="${Charts.escHtml(d.id)}"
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
                    title="Xóa khỏi danh sách tự nhập"
                  >✕</button>
                </li>
              `;
            }).join('')}
          </ul>
        `}
      </div>
    `;

    const builtinGroupHtml = `
      <div class="dataset-group">
        <p class="dataset-group-label"><span>Dữ liệu có sẵn (${builtinItems.length})</span></p>
        <ul class="dataset-list">
          ${builtinItems.map((d) => {
            const parsed = Scheduler.parseDatasetText(d.raw);
            const key = `preset:${d.id}`;
            const isActive = activeKey === key;
            return `
              <li>
                <button
                  type="button"
                  class="dataset-item-btn${isActive ? ' is-active' : ''}"
                  data-builtin-pick-id="${Charts.escHtml(d.id)}"
                  aria-current="${isActive ? 'true' : 'false'}"
                >
                  <span class="ds-name-wrap">
                    <span class="ds-name">${Charts.escHtml(d.name)}</span>
                    <span class="ds-sub">${Charts.escHtml(d.tag)}</span>
                  </span>
                  <span class="ds-pill">n=${parsed.processes.length}</span>
                </button>
              </li>
            `;
          }).join('')}
        </ul>
      </div>
    `;

    listEl.innerHTML = customGroupHtml + builtinGroupHtml;

    const gotoBtn = listEl.querySelector('[data-goto-custom-input]');
    if (gotoBtn) gotoBtn.addEventListener('click', () => switchCustomLeftPanel('input', false));

    listEl.querySelectorAll('[data-custom-pick-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = appState.custom.savedDatasets.find((x) => x.id === btn.dataset.customPickId);
        if (item) loadDatasetIntoCustom(item, `custom:${item.id}`);
      });
    });

    listEl.querySelectorAll('[data-custom-del-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.dataset.customDelId;
        appState.custom.savedDatasets = appState.custom.savedDatasets.filter((x) => x.id !== id);
        if (appState.custom.activeSourceKey === `custom:${id}`) appState.custom.activeSourceKey = null;
        saveCustomDatasetsStorage();
        renderCustomDataMenu();
        showToast('Đã xóa bộ dữ liệu khỏi danh sách tự nhập.');
      });
    });

    listEl.querySelectorAll('[data-builtin-pick-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ds = getPresetById(btn.dataset.builtinPickId);
        loadDatasetIntoCustom({ name: ds.name, raw: ds.raw }, `preset:${ds.id}`);
      });
    });
  }

  function renderCustomTableRows() {
    const list = $('custom-rows-list');
    list.innerHTML = appState.custom.rows.map((r, idx) => `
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
        appState.custom.rows[rowIdx][field] = e.target.value;
      });
    });

    list.querySelectorAll('[data-del-row]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.delRow);
        if (appState.custom.rows.length <= 1) {
          showCustomError('Cần giữ lại ít nhất 1 tiến trình trong danh sách.');
          return;
        }
        appState.custom.rows.splice(idx, 1);
        renderCustomTableRows();
      });
    });
  }

  function showCustomError(msg) {
    const box = $('custom-error-box');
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
    const q = qVal !== '' ? qVal : (appState.custom.quantum || 2);
    const lines = [`${appState.custom.rows.length} ${q}`];
    appState.custom.rows.forEach((r) => {
      lines.push(`${String(r.pid).trim() || 'P?'} ${r.arrival} ${r.burst}`);
    });
    const txt = lines.join('\n');
    appState.custom.rawText = txt;
    $('custom-raw-textarea').value = txt;
  }

  function switchCustomEditorMode(mode) {
    if (mode === appState.custom.editorMode) return;
    if (mode === 'text') {
      syncTableToText();
    } else {
      const parsed = Scheduler.parseDatasetText($('custom-raw-textarea').value);
      if (parsed.ok) {
        appState.custom.rows = parsed.processes.map((p) => ({ pid: p.pid, arrival: p.arrival, burst: p.burst }));
        appState.custom.quantum = parsed.quantum;
        $('custom-quantum').value = parsed.quantum;
        renderCustomTableRows();
      }
    }
    appState.custom.editorMode = mode;
    $('mode-btn-table').classList.toggle('is-active', mode === 'table');
    $('mode-btn-text').classList.toggle('is-active', mode === 'text');
    $('editor-mode-table').hidden = mode !== 'table';
    $('editor-mode-text').hidden = mode !== 'text';
  }

  function getValidatedCustomInput() {
    const name = ($('custom-name').value || '').trim() || 'du_lieu_tu_nhap.txt';
    if (appState.custom.editorMode === 'text') {
      const raw = $('custom-raw-textarea').value;
      const parsed = Scheduler.parseDatasetText(raw);
      if (!parsed.ok) return { ok: false, error: parsed.error };
      $('custom-quantum').value = parsed.quantum;
      appState.custom.quantum = parsed.quantum;
      appState.custom.rows = parsed.processes.map((p) => ({ pid: p.pid, arrival: p.arrival, burst: p.burst }));
      return {
        ok: true,
        name,
        processes: parsed.processes,
        quantum: parsed.quantum,
        raw: Scheduler.formatDatasetText(parsed.processes, parsed.quantum)
      };
    }
    const qVal = $('custom-quantum').value;
    const checked = Scheduler.validateProcessesAndQuantum(appState.custom.rows, qVal);
    if (!checked.ok) return { ok: false, error: checked.error };
    return {
      ok: true,
      name,
      processes: checked.processes,
      quantum: checked.quantum,
      raw: Scheduler.formatDatasetText(checked.processes, checked.quantum)
    };
  }

  function runCustomSimulation(saveToHistory) {
    stopPlayback('custom');
    const validated = getValidatedCustomInput();
    const pill = $('custom-status-pill');
    if (!validated.ok) {
      showCustomError(validated.error);
      pill.textContent = 'Dữ liệu có lỗi';
      pill.classList.add('is-error');
      return false;
    }

    showCustomError('');
    const sim = Scheduler.runAllAlgorithms(validated.processes, validated.quantum);
    appState.custom.activeSim = sim;
    appState.custom.activeProcesses = validated.processes;
    appState.custom.activeName = validated.name;
    appState.custom.activeQuantum = validated.quantum;
    appState.custom.chartState = {};
    appState.custom.rawText = validated.raw;
    $('custom-raw-textarea').value = validated.raw;
    pill.textContent = `Đã vẽ (${validated.processes.length} tiến trình · q=${validated.quantum})`;
    pill.classList.remove('is-error');

    renderCustomStage('fade');

    if (saveToHistory) {
      upsertCustomDataset({
        name: validated.name,
        quantum: validated.quantum,
        raw: validated.raw,
        n: validated.processes.length
      });
      addHistoryRecord({
        name: validated.name,
        source: 'custom',
        raw: validated.raw,
        quantum: validated.quantum,
        sim
      });
      showToast(`Đã vẽ biểu đồ và lưu "${validated.name}" vào Dữ liệu & Lịch sử.`);
    }
    return true;
  }

  function renderCustomStage(animMode) {
    const sim = appState.custom.activeSim;
    const processes = appState.custom.activeProcesses;
    if (!sim || !processes) return;

    $('custom-dataset-name').textContent = appState.custom.activeName;
    $('custom-dataset-meta').textContent = `n = ${processes.length} tiến trình · q = ${appState.custom.activeQuantum} · Dữ liệu tự nhập`;

    renderChartIntoStage(
      'custom',
      'custom-chart-viewport',
      'custom-chart-body',
      'custom-stage-dots',
      $('custom-chart-title'),
      $('custom-chart-index'),
      $('custom-chart-pills'),
      $('custom-chart-status'),
      sim,
      processes,
      appState.custom.activeQuantum,
      null,
      animMode
    );

    renderSummaryLedger($('custom-summary-ledger'), sim);
    renderInsightList($('custom-insight-list'), sim, null);
  }

  function applyQuickFill(kind) {
    showCustomError('');
    if (kind === 'mixed') {
      $('custom-name').value = 'ngan_dai_xen_ke.txt';
      $('custom-quantum').value = 4;
      appState.custom.rows = [
        { pid: 'L1', arrival: 0, burst: 22 },
        { pid: 'S1', arrival: 1, burst: 2 },
        { pid: 'S2', arrival: 2, burst: 3 },
        { pid: 'S3', arrival: 4, burst: 1 },
        { pid: 'L2', arrival: 5, burst: 18 },
        { pid: 'S4', arrival: 7, burst: 2 },
        { pid: 'S5', arrival: 9, burst: 3 }
      ];
    } else if (kind === 'random6' || kind === 'random12') {
      const count = kind === 'random6' ? 6 : 12;
      $('custom-name').value = `random_${count}_proc.txt`;
      $('custom-quantum').value = 4;
      const rows = [];
      let arr = 0;
      for (let i = 1; i <= count; i++) {
        if (i > 1) arr += Math.floor(Math.random() * 4);
        const burst = i % 3 === 1 ? 10 + Math.floor(Math.random() * 14) : 1 + Math.floor(Math.random() * 5);
        rows.push({ pid: `P${i}`, arrival: arr, burst });
      }
      appState.custom.rows = rows;
    } else if (kind === 'error-demo') {
      $('custom-name').value = 'test_loi_trung_pid.txt';
      $('custom-quantum').value = 2;
      appState.custom.rows = [
        { pid: 'P1', arrival: 0, burst: 5 },
        { pid: 'P2', arrival: 1, burst: 3 },
        { pid: 'P1', arrival: 2, burst: 4 }
      ];
      renderCustomTableRows();
      syncTableToText();
      runCustomSimulation(false);
      return;
    }
    renderCustomTableRows();
    syncTableToText();
    runCustomSimulation(false);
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
      activateTab('presets');
      selectPresetDataset(rec.presetId, rec.quantum);
      showToast(`Đã mở lại "${rec.name}" (q=${rec.quantum}).`);
      return;
    }
    const parsed = Scheduler.parseDatasetText(rec.raw);
    if (!parsed.ok) {
      showToast('Không thể đọc dữ liệu bản ghi lịch sử này.');
      return;
    }
    activateTab('custom');
    switchCustomLeftPanel('input', false);
    appState.custom.activeSourceKey = null;
    $('custom-name').value = rec.name;
    $('custom-quantum').value = rec.quantum;
    appState.custom.quantum = rec.quantum;
    appState.custom.rows = parsed.processes.map((p) => ({ pid: p.pid, arrival: p.arrival, burst: p.burst }));
    appState.custom.rawText = rec.raw;
    $('custom-raw-textarea').value = rec.raw;
    renderCustomTableRows();
    runCustomSimulation(false);
    showToast(`Đã nạp lại "${rec.name}" vào trang Nhập & vẽ.`);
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
    const [a, b] = selected;
    const fmtDiff = (va, vb, digits) => {
      const d = vb - va;
      const sign = d > 0 ? '+' : '';
      return `${sign}${d.toFixed(digits)}`;
    };

    panel.hidden = false;
    panel.innerHTML = `
      <div class="compare-head">
        <h3>Đối chiếu trực tiếp 2 lần chạy: <code>${Charts.escHtml(a.name)}</code> vs <code>${Charts.escHtml(b.name)}</code></h3>
        <button type="button" class="btn-ghost-sm" id="btn-clear-compare">Bỏ chọn so sánh</button>
      </div>
      <div class="ledger-table-wrap">
        <table class="ledger-table">
          <thead>
            <tr>
              <th>Chỉ số</th>
              <th>${Charts.escHtml(a.name)} (n=${a.n}, q=${a.quantum})</th>
              <th>${Charts.escHtml(b.name)} (n=${b.n}, q=${b.quantum})</th>
              <th>Chênh lệch (B − A)</th>
            </tr>
          </thead>
          <tbody>
            <tr><td>FCFS Avg WT</td><td data-label="${Charts.escHtml(a.name)}">${a.summary.fcfsWT.toFixed(3)}</td><td data-label="${Charts.escHtml(b.name)}">${b.summary.fcfsWT.toFixed(3)}</td><td data-label="Chênh lệch">${fmtDiff(a.summary.fcfsWT, b.summary.fcfsWT, 3)}</td></tr>
            <tr><td>Round Robin Avg WT</td><td data-label="${Charts.escHtml(a.name)}">${a.summary.rrWT.toFixed(3)}</td><td data-label="${Charts.escHtml(b.name)}">${b.summary.rrWT.toFixed(3)}</td><td data-label="Chênh lệch">${fmtDiff(a.summary.rrWT, b.summary.rrWT, 3)}</td></tr>
            <tr><td><strong>RR-HRRN Avg WT</strong></td><td data-label="${Charts.escHtml(a.name)}"><strong>${a.summary.impWT.toFixed(3)}</strong></td><td data-label="${Charts.escHtml(b.name)}"><strong>${b.summary.impWT.toFixed(3)}</strong></td><td data-label="Chênh lệch"><strong>${fmtDiff(a.summary.impWT, b.summary.impWT, 3)}</strong></td></tr>
            <tr><td>RR-HRRN Avg RT</td><td data-label="${Charts.escHtml(a.name)}">${a.summary.impRT.toFixed(3)}</td><td data-label="${Charts.escHtml(b.name)}">${b.summary.impRT.toFixed(3)}</td><td data-label="Chênh lệch">${fmtDiff(a.summary.impRT, b.summary.impRT, 3)}</td></tr>
            <tr><td>Switches (RR → RR-HRRN)</td><td data-label="${Charts.escHtml(a.name)}">${a.summary.swR} → ${a.summary.swI}</td><td data-label="${Charts.escHtml(b.name)}">${b.summary.swR} → ${b.summary.swI}</td><td data-label="Chênh lệch">${fmtDiff(a.summary.swI, b.summary.swI, 0)}</td></tr>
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
    renderHistoryCompare();
    const list = $('history-list');
    const filter = appState.history.filter;
    const filtered = appState.history.items.filter((it) => filter === 'all' || it.source === filter);

    if (filtered.length === 0) {
      list.innerHTML = `
        <div class="history-empty">
          <p>Chưa có bản ghi lịch sử nào${filter !== 'all' ? ' trong mục lọc này' : ''}.</p>
          <p>Hãy chạy mô phỏng ở trang <strong>Nhập &amp; vẽ dữ liệu</strong> hoặc bấm <strong>+ Lưu lịch sử</strong> ở trang <strong>Biểu đồ dữ liệu mẫu</strong>.</p>
          ${appState.history.items.length === 0 ? `<button type="button" class="btn-outline-sm" id="btn-load-bench-history">Nạp nhanh 3 mẫu đối chiếu chuẩn (sample · interleaved · equal_burst)</button>` : ''}
        </div>
      `;
      const loadBench = $('btn-load-bench-history');
      if (loadBench) {
        loadBench.addEventListener('click', () => {
          appState.history.items = buildSampleBenchmarkHistory();
          saveHistoryStorage();
          renderHistoryTab();
          showToast('Đã nạp 3 mẫu benchmark chuẩn vào Lịch sử.');
        });
      }
      return;
    }

    list.innerHTML = filtered.map((rec) => {
      const checked = appState.history.selectedIds.includes(rec.id);
      return `
        <article class="history-card${checked ? ' is-selected' : ''}">
          <input type="checkbox" class="history-check" data-compare-id="${rec.id}" ${checked ? 'checked' : ''} aria-label="Chọn ${Charts.escHtml(rec.name)} để so sánh">
          <div>
            <div class="history-name">${Charts.escHtml(rec.name)}</div>
            <div class="history-meta">
              <span class="source-tag is-${rec.source}">${rec.source === 'custom' ? 'Tự nhập' : 'Dữ liệu mẫu'}</span>
              <span>n = ${rec.n}</span>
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
      });
    });

    list.querySelectorAll('[data-compare-id]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const id = cb.dataset.compareId;
        if (cb.checked) {
          if (appState.history.selectedIds.length >= 2) appState.history.selectedIds.shift();
          appState.history.selectedIds.push(id);
        } else {
          appState.history.selectedIds = appState.history.selectedIds.filter((x) => x !== id);
        }
        list.querySelectorAll('[data-compare-id]').forEach((box) => {
          const isSel = appState.history.selectedIds.includes(box.dataset.compareId);
          box.checked = isSel;
          const card = box.closest('.history-card');
          if (card) card.classList.toggle('is-selected', isSel);
        });
        renderHistoryCompare();
      });
    });
  }

  // ============================================================================
  // SMOOTH DIRECTIONAL TAB SWITCHING
  // ============================================================================
  function activateTab(tabKey, focusTab) {
    const prevKey = appState.activeTab;
    const isSame = prevKey === tabKey;
    const direction = (TAB_ORDER[tabKey] || 0) >= (TAB_ORDER[prevKey] || 0) ? 'anim-forward' : 'anim-backward';

    stopPlayback('preset');
    stopPlayback('custom');
    appState.activeTab = tabKey;

    const tabs = Array.from(document.querySelectorAll('[role="tab"][data-tab]'));
    tabs.forEach((t) => {
      const isActive = t.dataset.tab === tabKey;
      t.setAttribute('aria-selected', isActive ? 'true' : 'false');
      t.tabIndex = isActive ? 0 : -1;
      t.toggleAttribute('focusgroupstart', isActive);
      if (isActive && focusTab) t.focus();
    });

    const panelMap = {
      presets: $('panel-presets'),
      custom: $('panel-custom'),
      history: $('panel-history')
    };

    Object.entries(panelMap).forEach(([key, panel]) => {
      panel.hidden = key !== tabKey;
    });

    updatePillGlider(false);

    const activePanel = panelMap[tabKey];
    if (!isSame && activePanel) {
      triggerPanelAnim(activePanel, direction);
    }

    if (tabKey === 'presets') {
      renderPresetStage('none');
    } else if (tabKey === 'custom') {
      if (!appState.custom.activeSim) runCustomSimulation(false);
      else renderCustomStage('none');
    } else if (tabKey === 'history') {
      renderHistoryTab();
    }
  }

  // ============================================================================
  // INIT & EVENT WIRING
  // ============================================================================
  function init() {
    initTheme();
    loadHistory();
    loadCustomDatasets();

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

    document.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.getAttribute('role') === 'tab')) {
        return;
      }
      if (document.querySelector('dialog[open]')) return;
      if (appState.activeTab === 'presets') {
        const ds = getPresetById(appState.preset.datasetId);
        if (ds.group === 'invalid') return;
        if (e.key === 'ArrowLeft') {
          stopPlayback('preset');
          appState.preset.chartIndex--;
          renderPresetStage('prev');
        } else if (e.key === 'ArrowRight') {
          stopPlayback('preset');
          appState.preset.chartIndex++;
          renderPresetStage('next');
        }
      } else if (appState.activeTab === 'custom' && appState.custom.activeSim) {
        if (e.key === 'ArrowLeft') {
          stopPlayback('custom');
          appState.custom.chartIndex--;
          renderCustomStage('prev');
        } else if (e.key === 'ArrowRight') {
          stopPlayback('custom');
          appState.custom.chartIndex++;
          renderCustomStage('next');
        }
      }
    });

    $('mobile-dataset-select').addEventListener('change', (e) => selectPresetDataset(e.target.value));

    $('preset-prev-chart').addEventListener('click', () => {
      stopPlayback('preset');
      appState.preset.chartIndex--;
      renderPresetStage('prev');
    });
    $('preset-next-chart').addEventListener('click', () => {
      stopPlayback('preset');
      appState.preset.chartIndex++;
      renderPresetStage('next');
    });

    const applyPresetQ = (val) => {
      const n = Math.max(1, Math.min(1000, Math.round(Number(val) || 1)));
      stopPlayback('preset');
      appState.preset.quantum = n;
      appState.preset.chartState.ganttView = null;
      renderPresetStage('fade');
    };
    $('preset-q-dec').addEventListener('click', () => applyPresetQ(appState.preset.quantum - 1));
    $('preset-q-inc').addEventListener('click', () => applyPresetQ(appState.preset.quantum + 1));
    $('preset-q-input').addEventListener('change', (e) => applyPresetQ(e.target.value));
    $('preset-q-reset').addEventListener('click', () => applyPresetQ(appState.preset.defaultQuantum));

    $('preset-save-history').addEventListener('click', () => {
      const ds = getPresetById(appState.preset.datasetId);
      const parsed = Scheduler.parseDatasetText(ds.raw);
      if (!parsed.ok) return;
      const sim = Scheduler.runAllAlgorithms(parsed.processes, appState.preset.quantum);
      addHistoryRecord({
        name: ds.name,
        source: 'preset',
        presetId: ds.id,
        raw: ds.raw,
        quantum: appState.preset.quantum,
        sim
      });
      showToast(`Đã lưu "${ds.name}" (q=${appState.preset.quantum}) vào Lịch sử.`);
    });

    $('btn-toggle-raw-file').addEventListener('click', () => {
      appState.preset.showRaw = !appState.preset.showRaw;
      $('preset-raw-drawer').hidden = !appState.preset.showRaw;
      $('btn-toggle-raw-file').setAttribute('aria-expanded', String(appState.preset.showRaw));
      $('btn-toggle-raw-file').textContent = appState.preset.showRaw ? 'Ẩn tệp gốc' : 'Xem tệp gốc';
    });

    $('btn-clone-to-custom').addEventListener('click', () => {
      const ds = getPresetById(appState.preset.datasetId);
      const parsed = Scheduler.parseDatasetText(ds.raw);
      activateTab('custom');
      switchCustomLeftPanel('input', false);
      appState.custom.activeSourceKey = null;
      $('custom-name').value = `copy_${ds.name}`;
      if (parsed.ok) {
        appState.custom.quantum = appState.preset.quantum;
        $('custom-quantum').value = appState.preset.quantum;
        appState.custom.rows = parsed.processes.map((p) => ({ pid: p.pid, arrival: p.arrival, burst: p.burst }));
        renderCustomTableRows();
        syncTableToText();
        switchCustomEditorMode('table');
        runCustomSimulation(false);
      } else {
        $('custom-raw-textarea').value = ds.raw;
        switchCustomEditorMode('text');
        runCustomSimulation(false);
      }
      showToast(`Đã sao chép "${ds.name}" sang trang Nhập & vẽ để chỉnh sửa.`);
    });

    renderCustomTableRows();
    syncTableToText();
    renderCustomDataMenu();

    const customPanelBtns = Array.from(document.querySelectorAll('[data-custom-panel]'));
    customPanelBtns.forEach((btn, idx) => {
      btn.addEventListener('click', () => switchCustomLeftPanel(btn.dataset.customPanel, false));
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const next = customPanelBtns[(idx + 1) % customPanelBtns.length];
          switchCustomLeftPanel(next.dataset.customPanel, true);
        }
      });
    });

    $('mode-btn-table').addEventListener('click', () => switchCustomEditorMode('table'));
    $('mode-btn-text').addEventListener('click', () => switchCustomEditorMode('text'));

    $('btn-add-proc-row').addEventListener('click', () => {
      const nextNum = appState.custom.rows.length + 1;
      const lastArr = appState.custom.rows.length ? Number(appState.custom.rows[appState.custom.rows.length - 1].arrival) || 0 : 0;
      appState.custom.rows.push({ pid: `P${nextNum}`, arrival: lastArr + 1, burst: 4 });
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
        runCustomSimulation(true);
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    $('custom-form').addEventListener('submit', (e) => {
      e.preventDefault();
      runCustomSimulation(true);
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

    $('custom-prev-chart').addEventListener('click', () => {
      stopPlayback('custom');
      appState.custom.chartIndex--;
      renderCustomStage('prev');
    });
    $('custom-next-chart').addEventListener('click', () => {
      stopPlayback('custom');
      appState.custom.chartIndex++;
      renderCustomStage('next');
    });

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

    // 4-Tab Interactive Presentation Guide Dialog
    const dialog = $('guide-dialog');
    const GUIDE_SLIDE_TITLES = [
      'Đề bài & Quy ước',
      'Cấu trúc Dữ liệu & C++',
      '3 Thuật toán & RR-HRRN',
      'Kiểm thử & Đánh giá'
    ];
    let guideTabIdx = 0;
    let guideBenchBuilt = false;

    const buildGuideBenchmarkTable = () => {
      if (guideBenchBuilt) return;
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
        return `
          <tr>
            <td><strong><code>${Charts.escHtml(ds.name)}</code></strong><span class="bench-ds-sub">${Charts.escHtml(ds.tag)}</span></td>
            <td class="num">${parsed.processes.length}</td>
            <td class="num">${parsed.quantum}</td>
            <td${clsF}>${Charts.fmtFixed(sim.fcfs.avgWaiting, 3)}</td>
            <td${clsR}>${Charts.fmtFixed(sim.rr.avgWaiting, 3)}</td>
            <td${clsI}>${Charts.fmtFixed(sim.rrhrrn.avgWaiting, 3)}</td>
            <td class="num">${sim.rr.maxWaiting} / <strong>${sim.rrhrrn.maxWaiting}</strong></td>
            <td class="num">${sim.rr.contextSwitches} / <strong>${sim.rrhrrn.contextSwitches}</strong></td>
            <td><button type="button" class="bench-jump-btn" data-guide-jump-ds="${Charts.escHtml(ds.id)}">Xem ↗</button></td>
          </tr>
        `;
      }).join('');
      guideBenchBuilt = true;
    };

    const activateGuideTab = (idx, focusTab) => {
      const clamped = Math.max(0, Math.min(GUIDE_SLIDE_TITLES.length - 1, idx));
      guideTabIdx = clamped;
      if (clamped === 3) buildGuideBenchmarkTable();

      const gTabs = Array.from(dialog.querySelectorAll('.guide-tab[data-guide-tab]'));
      gTabs.forEach((t) => {
        const active = Number(t.dataset.guideTab) === clamped;
        t.setAttribute('aria-selected', String(active));
        t.tabIndex = active ? 0 : -1;
        if (active && focusTab) t.focus();
      });

      dialog.querySelectorAll('.guide-pane[data-guide-pane]').forEach((pane) => {
        pane.hidden = Number(pane.dataset.guidePane) !== clamped;
      });

      const body = $('guide-dialog-body');
      if (body) body.scrollTop = 0;

      const counter = $('guide-step-counter');
      if (counter) counter.textContent = `Phần ${clamped + 1} / ${GUIDE_SLIDE_TITLES.length} · ${GUIDE_SLIDE_TITLES[clamped]}`;
      const prevBtn = $('btn-guide-prev');
      const nextBtn = $('btn-guide-next');
      if (prevBtn) prevBtn.disabled = clamped === 0;
      if (nextBtn) nextBtn.disabled = clamped === GUIDE_SLIDE_TITLES.length - 1;
    };

    const gTabs = Array.from(dialog.querySelectorAll('.guide-tab[data-guide-tab]'));
    gTabs.forEach((t) => {
      const tIdx = Number(t.dataset.guideTab);
      t.addEventListener('click', () => activateGuideTab(tIdx, false));
      t.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          activateGuideTab((tIdx + 1) % GUIDE_SLIDE_TITLES.length, true);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          activateGuideTab((tIdx - 1 + GUIDE_SLIDE_TITLES.length) % GUIDE_SLIDE_TITLES.length, true);
        } else if (e.key === 'Home') {
          e.preventDefault();
          activateGuideTab(0, true);
        } else if (e.key === 'End') {
          e.preventDefault();
          activateGuideTab(GUIDE_SLIDE_TITLES.length - 1, true);
        }
      });
    });

    $('btn-guide-prev').addEventListener('click', () => activateGuideTab(guideTabIdx - 1, false));
    $('btn-guide-next').addEventListener('click', () => activateGuideTab(guideTabIdx + 1, false));

    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) {
        dialog.close();
        return;
      }
      const jumpBtn = e.target.closest('[data-guide-jump-ds]');
      if (jumpBtn) {
        const dsId = jumpBtn.dataset.guideJumpDs;
        const ds = getPresetById(dsId);
        dialog.close();
        activateTab('presets', false);
        appState.preset.chartIndex = 0;
        selectPresetDataset(ds.id);
        showToast(`Đang trình diễn "${ds.name}".`);
      }
    });

    $('btn-open-guide').addEventListener('click', () => {
      buildGuideBenchmarkTable();
      activateGuideTab(guideTabIdx, false);
      if (typeof dialog.showModal === 'function') dialog.showModal();
    });
    $('btn-close-guide').addEventListener('click', () => dialog.close());

    const tablist = $('main-pill-tablist');
    if (typeof ResizeObserver !== 'undefined' && tablist) {
      const ro = new ResizeObserver(() => updatePillGlider(true));
      ro.observe(tablist);
    }
    window.addEventListener('resize', () => updatePillGlider(true), { passive: true });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => updatePillGlider(true));
    }

    selectPresetDataset('sample');
    requestAnimationFrame(() => updatePillGlider(true));
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
