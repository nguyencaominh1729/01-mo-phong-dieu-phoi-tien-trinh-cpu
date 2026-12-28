// Exact JavaScript port of main.cpp CPU Scheduling Engine (FCFS, Round Robin, RR-HRRN)
// Works both in browser (window.CPUSim.Scheduler) and Node.js (for automated C++ parity tests).
(function (root) {
  'use strict';

  function parseStrictInt(str) {
    if (typeof str !== 'string') return { ok: false, value: 0 };
    const s = str.trim();
    if (!/^[+-]?\d+$/.test(s)) return { ok: false, value: 0 };
    const num = Number(s);
    if (!Number.isSafeInteger(num)) return { ok: false, value: 0 };
    return { ok: true, value: num };
  }

  function parseDatasetText(rawText) {
    const processes = [];
    let quantum = 0;
    let expectedN = 0;
    let hasHeader = false;
    const seenPids = new Set();

    const lines = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

    for (let idx = 0; idx < lines.length; idx++) {
      const lineNo = idx + 1;
      const line = lines[idx].trim();
      if (!line) continue;

      const tokens = line.split(/\s+/);

      if (!hasHeader) {
        if (tokens.length !== 2) {
          return {
            ok: false,
            error: `Dòng ${lineNo}: Tiêu đề phải gồm đúng 2 số nguyên 'n q'.`,
            lineNo,
            processes: [],
            quantum: 0
          };
        }
        const nParsed = parseStrictInt(tokens[0]);
        const qParsed = parseStrictInt(tokens[1]);
        if (!nParsed.ok || !qParsed.ok) {
          return {
            ok: false,
            error: `Dòng ${lineNo}: Giá trị n hoặc q không phải số nguyên hợp lệ.`,
            lineNo,
            processes: [],
            quantum: 0
          };
        }
        expectedN = nParsed.value;
        quantum = qParsed.value;
        if (expectedN <= 0) {
          return {
            ok: false,
            error: `Dòng ${lineNo}: Số tiến trình n phải > 0.`,
            lineNo,
            processes: [],
            quantum: 0
          };
        }
        if (quantum <= 0) {
          return {
            ok: false,
            error: `Dòng ${lineNo}: Lượng tử thời gian q phải > 0 (hiện tại q = ${quantum}).`,
            lineNo,
            processes: [],
            quantum: 0
          };
        }
        hasHeader = true;
        continue;
      }

      if (tokens.length !== 3) {
        return {
          ok: false,
          error: `Dòng ${lineNo}: Mỗi dòng phải gồm đúng 3 giá trị 'PID A B'.`,
          lineNo,
          processes: [],
          quantum
        };
      }

      const pid = tokens[0];
      const aParsed = parseStrictInt(tokens[1]);
      const bParsed = parseStrictInt(tokens[2]);
      if (!aParsed.ok) {
        return {
          ok: false,
          error: `Dòng ${lineNo}: Thời điểm đến của '${pid}' không hợp lệ.`,
          lineNo,
          processes: [],
          quantum
        };
      }
      if (!bParsed.ok) {
        return {
          ok: false,
          error: `Dòng ${lineNo}: Thời lượng chạy của '${pid}' không hợp lệ.`,
          lineNo,
          processes: [],
          quantum
        };
      }
      if (seenPids.has(pid)) {
        return {
          ok: false,
          error: `Dòng ${lineNo}: Trùng mã tiến trình '${pid}'.`,
          lineNo,
          processes: [],
          quantum
        };
      }
      if (aParsed.value < 0) {
        return {
          ok: false,
          error: `Dòng ${lineNo}: Thời điểm đến âm tại '${pid}'.`,
          lineNo,
          processes: [],
          quantum
        };
      }
      if (bParsed.value <= 0) {
        return {
          ok: false,
          error: `Dòng ${lineNo}: Thời lượng chạy phải > 0 tại '${pid}'.`,
          lineNo,
          processes: [],
          quantum
        };
      }

      seenPids.add(pid);
      processes.push({
        pid,
        arrival: aParsed.value,
        burst: bParsed.value,
        inputIndex: processes.length
      });
    }

    if (!hasHeader) {
      return { ok: false, error: 'Tệp dữ liệu rỗng.', lineNo: 1, processes: [], quantum: 0 };
    }
    if (processes.length !== expectedN) {
      return {
        ok: false,
        error: `Số dòng tiến trình (${processes.length}) không khớp với n khai báo (${expectedN}).`,
        lineNo: lines.length,
        processes: [],
        quantum
      };
    }

    return { ok: true, error: '', processes, quantum };
  }

  function formatDatasetText(processes, quantum) {
    const header = `${processes.length} ${quantum}`;
    const body = processes.map((p) => `${p.pid} ${p.arrival} ${p.burst}`);
    return [header, ...body].join('\n');
  }

  function validateProcessesAndQuantum(rows, quantum) {
    const qParsed = parseStrictInt(String(quantum));
    if (!qParsed.ok || qParsed.value <= 0) {
      return { ok: false, error: `Lượng tử thời gian q phải là số nguyên dương (hiện tại q = ${quantum}).`, processes: [], quantum: 0 };
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      return { ok: false, error: 'Cần ít nhất 1 tiến trình để chạy mô phỏng.', processes: [], quantum: qParsed.value };
    }
    const processes = [];
    const seen = new Set();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const pid = String(r.pid || '').trim();
      if (!pid || /\s/.test(pid)) {
        return { ok: false, error: `Tiến trình dòng ${i + 1}: Mã PID không được rỗng hoặc chứa khoảng trắng.`, processes: [], quantum: qParsed.value };
      }
      if (seen.has(pid)) {
        return { ok: false, error: `Tiến trình dòng ${i + 1}: Trùng mã tiến trình '${pid}'.`, processes: [], quantum: qParsed.value };
      }
      const a = parseStrictInt(String(r.arrival));
      if (!a.ok || a.value < 0) {
        return { ok: false, error: `Tiến trình '${pid}': Thời điểm đến phải là số nguyên >= 0.`, processes: [], quantum: qParsed.value };
      }
      const b = parseStrictInt(String(r.burst));
      if (!b.ok || b.value <= 0) {
        return { ok: false, error: `Tiến trình '${pid}': Thời lượng CPU (Burst) phải là số nguyên > 0.`, processes: [], quantum: qParsed.value };
      }
      seen.add(pid);
      processes.push({ pid, arrival: a.value, burst: b.value, inputIndex: i });
    }
    return { ok: true, error: '', processes, quantum: qParsed.value };
  }

  // Matches comesBefore + stable Merge Sort in main.cpp
  function sortByArrival(processes) {
    return processes.slice().sort((a, b) => {
      if (a.arrival !== b.arrival) return a.arrival - b.arrival;
      return a.inputIndex - b.inputIndex;
    });
  }

  // O(1) linked-list ReadyQueue mirroring main.cpp
  class ReadyQueue {
    constructor() {
      this.head = null;
      this.tail = null;
      this.count = 0;
    }
    push(val) {
      const node = { val, next: null };
      if (!this.tail) {
        this.head = node;
        this.tail = node;
      } else {
        this.tail.next = node;
        this.tail = node;
      }
      this.count++;
    }
    front() {
      return this.head ? this.head.val : -1;
    }
    pop() {
      if (!this.head) return;
      this.head = this.head.next;
      if (!this.head) this.tail = null;
      this.count--;
    }
    empty() {
      return this.count === 0;
    }
  }

  function verifySchedule(processes, result, isFCFS) {
    const n = processes.length;
    result.valid = true;
    result.verifyError = '';
    const sumGantt = new Array(n).fill(0);
    let expectedTime = 0;

    for (let i = 0; i < result.gantt.length; i++) {
      const s = result.gantt[i];
      if (s.start !== expectedTime || s.end <= s.start) {
        result.valid = false;
        result.verifyError = 'Biểu đồ Gantt bị gián đoạn hoặc chồng lấn.';
        return;
      }
      expectedTime = s.end;
      if (s.processIndex >= 0) {
        if (s.start < processes[s.processIndex].arrival) {
          result.valid = false;
          result.verifyError = `Tiến trình ${processes[s.processIndex].pid} chạy trước khi đến.`;
          return;
        }
        sumGantt[s.processIndex] += (s.end - s.start);
      }
    }

    for (let i = 0; i < n; i++) {
      const m = result.metrics[i];
      if (sumGantt[i] !== processes[i].burst) {
        result.valid = false;
        result.verifyError = `Tổng thời gian chạy của ${m.pid} không bằng Burst ban đầu.`;
        return;
      }
      if (m.waiting < 0 || m.response < 0 || m.turnaround !== m.waiting + m.burst || m.response > m.waiting) {
        result.valid = false;
        result.verifyError = `Sai công thức chỉ số thời gian tại ${m.pid}.`;
        return;
      }
      if (isFCFS && m.response !== m.waiting) {
        result.valid = false;
        result.verifyError = `FCFS phải có Response == Waiting tại ${m.pid}.`;
        return;
      }
    }
  }

  function computeSummary(processes, firstRun, completion, result) {
    const n = processes.length;
    const ganttSum = new Array(n).fill(0);
    let totalBusy = 0;
    let totalIdle = 0;

    for (let i = 0; i < result.gantt.length; i++) {
      const s = result.gantt[i];
      const dur = s.end - s.start;
      if (s.processIndex < 0) {
        totalIdle += dur;
      } else {
        totalBusy += dur;
        ganttSum[s.processIndex] += dur;
      }
    }

    let sumW = 0;
    let sumR = 0;
    let sumTAT = 0;
    let maxWaiting = -1;
    let maxWaitingPid = '';
    const metrics = new Array(n);

    for (let i = 0; i < n; i++) {
      const arrival = processes[i].arrival;
      const burst = processes[i].burst;
      const fRun = firstRun[i];
      const comp = completion[i];
      const turnaround = comp - arrival;
      const waiting = turnaround - burst;
      const response = fRun - arrival;

      sumW += waiting;
      sumR += response;
      sumTAT += turnaround;

      if (waiting > maxWaiting) {
        maxWaiting = waiting;
        maxWaitingPid = processes[i].pid;
      }

      metrics[i] = {
        pid: processes[i].pid,
        inputIndex: i,
        arrival,
        burst,
        firstRun: fRun,
        completion: comp,
        turnaround,
        waiting,
        response,
        executedOnGantt: ganttSum[i]
      };
    }

    result.metrics = metrics;
    result.totalBusy = totalBusy;
    result.totalIdle = totalIdle;
    result.makespan = result.gantt.length ? result.gantt[result.gantt.length - 1].end : 0;
    result.cpuUtilization = result.makespan > 0 ? (totalBusy / result.makespan) * 100 : 0;
    result.sumWaiting = sumW;
    result.sumResponse = sumR;
    result.sumTurnaround = sumTAT;
    result.avgWaiting = sumW / n;
    result.avgResponse = sumR / n;
    result.avgTurnaround = sumTAT / n;
    result.maxWaiting = maxWaiting;
    result.maxWaitingPid = maxWaitingPid;
  }

  function runFCFS(processes) {
    const n = processes.length;
    const sorted = sortByArrival(processes);
    const res = {
      algoId: 'fcfs',
      algoName: 'FCFS',
      shortName: 'FCFS',
      gantt: [],
      metrics: [],
      contextSwitches: 0,
      valid: false,
      verifyError: ''
    };
    const firstRun = new Array(n).fill(-1);
    const completion = new Array(n).fill(0);
    let currentTime = 0;
    let lastPidIndex = -1;

    for (let i = 0; i < n; i++) {
      const p = sorted[i];
      if (currentTime < p.arrival) {
        res.gantt.push({ label: 'IDLE', processIndex: -1, start: currentTime, end: p.arrival });
        currentTime = p.arrival;
      }
      if (lastPidIndex !== -1 && lastPidIndex !== p.inputIndex) {
        res.contextSwitches++;
      }
      firstRun[p.inputIndex] = currentTime;
      const finishTime = currentTime + p.burst;
      completion[p.inputIndex] = finishTime;
      res.gantt.push({ label: p.pid, processIndex: p.inputIndex, start: currentTime, end: finishTime });
      currentTime = finishTime;
      lastPidIndex = p.inputIndex;
    }

    computeSummary(processes, firstRun, completion, res);
    verifySchedule(processes, res, true);
    return res;
  }

  function runRoundRobin(processes, q) {
    const n = processes.length;
    const sorted = sortByArrival(processes);
    const res = {
      algoId: 'rr',
      algoName: `Round Robin (q=${q})`,
      shortName: `RR (q=${q})`,
      quantum: q,
      gantt: [],
      metrics: [],
      contextSwitches: 0,
      valid: false,
      verifyError: ''
    };
    const remaining = sorted.map((p) => p.burst);
    const firstRun = new Array(n).fill(-1);
    const completion = new Array(n).fill(0);
    const readyQueue = new ReadyQueue();
    let nextArrival = 0;
    let completed = 0;
    let currentTime = 0;
    let lastPidIndex = -1;

    while (completed < n) {
      if (readyQueue.empty()) {
        if (currentTime < sorted[nextArrival].arrival) {
          res.gantt.push({ label: 'IDLE', processIndex: -1, start: currentTime, end: sorted[nextArrival].arrival });
          currentTime = sorted[nextArrival].arrival;
        }
        while (nextArrival < n && sorted[nextArrival].arrival <= currentTime) {
          readyQueue.push(nextArrival);
          nextArrival++;
        }
      }

      const cur = readyQueue.front();
      readyQueue.pop();
      const p = sorted[cur];

      if (lastPidIndex !== -1 && lastPidIndex !== p.inputIndex) {
        res.contextSwitches++;
      }
      if (firstRun[p.inputIndex] === -1) {
        firstRun[p.inputIndex] = currentTime;
      }

      const runTime = Math.min(q, remaining[cur]);
      const remBefore = remaining[cur];
      res.gantt.push({
        label: p.pid,
        processIndex: p.inputIndex,
        start: currentTime,
        end: currentTime + runTime,
        remBefore,
        remAfter: remBefore - runTime
      });

      currentTime += runTime;
      remaining[cur] -= runTime;
      lastPidIndex = p.inputIndex;

      while (nextArrival < n && sorted[nextArrival].arrival <= currentTime) {
        readyQueue.push(nextArrival);
        nextArrival++;
      }

      if (remaining[cur] > 0) {
        readyQueue.push(cur);
      } else {
        completed++;
        completion[p.inputIndex] = currentTime;
      }
    }

    computeSummary(processes, firstRun, completion, res);
    verifySchedule(processes, res, false);
    return res;
  }

  function isBetterHRRN(pA, remA, pB, remB, currentTime) {
    const waitA = (currentTime - pA.arrival) - (pA.burst - remA);
    const waitB = (currentTime - pB.arrival) - (pB.burst - remB);

    const lhs = BigInt(waitA) * BigInt(remB);
    const rhs = BigInt(waitB) * BigInt(remA);
    if (lhs !== rhs) return lhs > rhs;

    if (remA !== remB) return remA < remB;
    if (pA.arrival !== pB.arrival) return pA.arrival < pB.arrival;
    return pA.inputIndex < pB.inputIndex;
  }

  function runRRHRRN(processes, q) {
    const n = processes.length;
    const sorted = sortByArrival(processes);
    const res = {
      algoId: 'rrhrrn',
      algoName: `RR-HRRN (q=${q})`,
      shortName: `RR-HRRN (q=${q})`,
      quantum: q,
      gantt: [],
      metrics: [],
      contextSwitches: 0,
      valid: false,
      verifyError: ''
    };
    const remaining = sorted.map((p) => p.burst);
    const firstRun = new Array(n).fill(-1);
    const completion = new Array(n).fill(0);
    const readyList = [];
    let nextArrival = 0;
    let completed = 0;
    let currentTime = 0;
    let lastPidIndex = -1;

    while (completed < n) {
      if (readyList.length === 0) {
        if (currentTime < sorted[nextArrival].arrival) {
          res.gantt.push({ label: 'IDLE', processIndex: -1, start: currentTime, end: sorted[nextArrival].arrival });
          currentTime = sorted[nextArrival].arrival;
        }
        while (nextArrival < n && sorted[nextArrival].arrival <= currentTime) {
          readyList.push(nextArrival);
          nextArrival++;
        }
      }

      let bestPos = 0;
      for (let i = 1; i < readyList.length; i++) {
        const cand = readyList[i];
        const best = readyList[bestPos];
        if (isBetterHRRN(sorted[cand], remaining[cand], sorted[best], remaining[best], currentTime)) {
          bestPos = i;
        }
      }

      const cur = readyList[bestPos];
      readyList[bestPos] = readyList[readyList.length - 1];
      readyList.pop();
      const p = sorted[cur];

      if (lastPidIndex !== -1 && lastPidIndex !== p.inputIndex) {
        res.contextSwitches++;
      }
      if (firstRun[p.inputIndex] === -1) {
        firstRun[p.inputIndex] = currentTime;
      }

      const remBefore = remaining[cur];
      const waitAtStart = (currentTime - p.arrival) - (p.burst - remBefore);
      const responseRatio = 1 + (waitAtStart / remBefore);
      const runTime = Math.min(q, remBefore);

      res.gantt.push({
        label: p.pid,
        processIndex: p.inputIndex,
        start: currentTime,
        end: currentTime + runTime,
        remBefore,
        remAfter: remBefore - runTime,
        waitAtStart,
        responseRatio
      });

      currentTime += runTime;
      remaining[cur] -= runTime;
      lastPidIndex = p.inputIndex;

      while (nextArrival < n && sorted[nextArrival].arrival <= currentTime) {
        readyList.push(nextArrival);
        nextArrival++;
      }

      if (remaining[cur] > 0) {
        readyList.push(cur);
      } else {
        completed++;
        completion[p.inputIndex] = currentTime;
      }
    }

    computeSummary(processes, firstRun, completion, res);
    verifySchedule(processes, res, false);
    return res;
  }

  function runAllAlgorithms(processes, q) {
    const fcfs = runFCFS(processes);
    const rr = runRoundRobin(processes, q);
    const rrhrrn = runRRHRRN(processes, q);
    return {
      quantum: q,
      processCount: processes.length,
      fcfs,
      rr,
      rrhrrn,
      list: [fcfs, rr, rrhrrn],
      diffFcfsToRr: computeFcfsDiff(fcfs, rr),
      diffFcfsToImp: computeFcfsDiff(fcfs, rrhrrn)
    };
  }

  function computeFcfsDiff(fcfs, other) {
    const rows = [];
    let servedEarlier = 0;
    let waitImproved = 0;
    let waitWorsened = 0;
    let waitSame = 0;

    for (let i = 0; i < fcfs.metrics.length; i++) {
      const f = fcfs.metrics[i];
      const o = other.metrics[i];
      const deltaFirstRun = o.firstRun - f.firstRun;
      const deltaWait = o.waiting - f.waiting;
      const deltaResponse = o.response - f.response;
      if (deltaFirstRun < 0) servedEarlier++;
      if (deltaWait < 0) waitImproved++;
      else if (deltaWait > 0) waitWorsened++;
      else waitSame++;

      let status = 'Không đổi';
      if (deltaFirstRun < 0 && deltaWait < 0) status = 'Sớm hơn & giảm chờ';
      else if (deltaFirstRun < 0 && deltaWait > 0) status = 'Đáp ứng sớm, chờ lâu hơn';
      else if (deltaFirstRun < 0) status = 'Phục vụ sớm hơn';
      else if (deltaWait < 0) status = 'Giảm thời gian chờ';
      else if (deltaWait > 0) status = 'Phải chờ lâu hơn';

      rows.push({
        pid: f.pid,
        arrival: f.arrival,
        burst: f.burst,
        fcfsFirstRun: f.firstRun,
        otherFirstRun: o.firstRun,
        deltaFirstRun,
        fcfsWait: f.waiting,
        otherWait: o.waiting,
        deltaWait,
        fcfsResp: f.response,
        otherResp: o.response,
        deltaResponse,
        status
      });
    }

    return { rows, servedEarlier, waitImproved, waitWorsened, waitSame };
  }

  function buildQuantumSweepList(activeQ, processes) {
    const maxBurst = processes.reduce((mx, p) => Math.max(mx, p.burst), 1);
    const base = new Set([1, 2, 4, 8, activeQ]);
    if (maxBurst >= 16) base.add(12);
    if (maxBurst >= 20) base.add(16);
    if (activeQ > 16) base.add(Math.max(1, Math.round(activeQ / 2)));
    const arr = Array.from(base).filter((v) => v > 0).sort((a, b) => a - b);
    return arr.slice(0, 6);
  }

  function runMultiQuantum(processes, qList) {
    const fcfs = runFCFS(processes);
    const points = qList.map((q) => {
      const rr = runRoundRobin(processes, q);
      const rrhrrn = runRRHRRN(processes, q);
      return { q, rr, rrhrrn };
    });
    return { fcfs, qList, points };
  }

  function pctChange(base, current) {
    if (base === 0) return current === 0 ? 0 : 100;
    return ((current - base) / base) * 100;
  }

  function generateAnalysis(sim, datasetMeta) {
    const { fcfs, rr, rrhrrn } = sim;
    const wtVsFcfs = pctChange(fcfs.avgWaiting, rrhrrn.avgWaiting);
    const wtVsRr = pctChange(rr.avgWaiting, rrhrrn.avgWaiting);
    const swVsRr = pctChange(rr.contextSwitches, rrhrrn.contextSwitches);

    const bullets = [];
    if (datasetMeta && datasetMeta.note) {
      bullets.push({ kind: 'context', text: datasetMeta.note });
    }

    if (rrhrrn.avgWaiting < fcfs.avgWaiting && rrhrrn.avgWaiting < rr.avgWaiting) {
      bullets.push({
        kind: 'win',
        text: `RR-HRRN đạt thời gian chờ trung bình thấp nhất (${rrhrrn.avgWaiting.toFixed(3)}), giảm ${Math.abs(wtVsFcfs).toFixed(1)}% so với FCFS và ${Math.abs(wtVsRr).toFixed(1)}% so với Round Robin.`
      });
    } else if (rrhrrn.avgWaiting === fcfs.avgWaiting && rrhrrn.avgWaiting === rr.avgWaiting) {
      bullets.push({
        kind: 'neutral',
        text: `Cả ba thuật toán cùng cho Avg WT = ${fcfs.avgWaiting.toFixed(3)} do không phát sinh tranh chấp CPU hoặc chỉ có 1 tiến trình sẵn sàng tại mỗi thời điểm.`
      });
    } else if (rrhrrn.avgWaiting > fcfs.avgWaiting) {
      bullets.push({
        kind: 'tradeoff',
        text: `Trường hợp đánh đổi: RR-HRRN có Avg WT = ${rrhrrn.avgWaiting.toFixed(3)}, cao hơn FCFS (${fcfs.avgWaiting.toFixed(3)}) nhưng vẫn cải thiện ${Math.abs(wtVsRr).toFixed(1)}% so với Round Robin thuần (${rr.avgWaiting.toFixed(3)}).`
      });
    } else {
      bullets.push({
        kind: 'win',
        text: `RR-HRRN đạt Avg WT = ${rrhrrn.avgWaiting.toFixed(3)}, thấp hơn hoặc bằng cả FCFS (${fcfs.avgWaiting.toFixed(3)}) và Round Robin (${rr.avgWaiting.toFixed(3)}).`
      });
    }

    if (rr.contextSwitches > 0 && rrhrrn.contextSwitches < rr.contextSwitches) {
      bullets.push({
        kind: 'win',
        text: `Số lần đổi tiến trình (Context Switches) giảm từ ${rr.contextSwitches} (RR) xuống ${rrhrrn.contextSwitches} (RR-HRRN), tiết kiệm ${Math.abs(swVsRr).toFixed(1)}% lượt chuyển ngữ cảnh.`
      });
    }

    if (rr.avgResponse < rrhrrn.avgResponse) {
      bullets.push({
        kind: 'tradeoff',
        text: `Đánh đổi thời gian đáp ứng: Round Robin đạt Avg RT = ${rr.avgResponse.toFixed(3)} (phản hồi nhanh hơn RR-HRRN: ${rrhrrn.avgResponse.toFixed(3)}) nhờ xoay vòng đều mọi tiến trình mới đến.`
      });
    } else if (rrhrrn.avgResponse <= rr.avgResponse && rrhrrn.avgResponse < fcfs.avgResponse) {
      bullets.push({
        kind: 'win',
        text: `RR-HRRN cũng đạt thời gian đáp ứng trung bình tốt nhất (${rrhrrn.avgResponse.toFixed(3)} vs RR ${rr.avgResponse.toFixed(3)}, FCFS ${fcfs.avgResponse.toFixed(3)}).`
      });
    }

    const maxStatus = rrhrrn.maxWaiting <= rr.maxWaiting
      ? `Chống đói CPU (Aging): Max WT của RR-HRRN là ${rrhrrn.maxWaiting} (${rrhrrn.maxWaitingPid}), không vượt quá RR (${rr.maxWaiting} — ${rr.maxWaitingPid}).`
      : `Cần theo dõi công bằng: Max WT của RR-HRRN là ${rrhrrn.maxWaiting} (${rrhrrn.maxWaitingPid}), cao hơn RR (${rr.maxWaiting} — ${rr.maxWaitingPid}).`;
    bullets.push({ kind: rrhrrn.maxWaiting <= rr.maxWaiting ? 'neutral' : 'tradeoff', text: maxStatus });

    return bullets;
  }

  function checkExpectedMatch(dataset, sim, activeQ) {
    if (!dataset || !dataset.expected) return null;
    const parsedDefault = parseDatasetText(dataset.raw);
    if (!parsedDefault.ok || parsedDefault.quantum !== activeQ) {
      return { applicable: false, defaultQ: parsedDefault.quantum };
    }
    const eps = 1e-9;
    const matchFcfs = Math.abs(sim.fcfs.avgWaiting - dataset.expected.fcfsW) < eps;
    const matchRr = Math.abs(sim.rr.avgWaiting - dataset.expected.rrW) < eps;
    return {
      applicable: true,
      matched: matchFcfs && matchRr,
      expectedFcfs: dataset.expected.fcfsW,
      expectedRr: dataset.expected.rrW
    };
  }

  const Scheduler = {
    parseStrictInt,
    parseDatasetText,
    formatDatasetText,
    validateProcessesAndQuantum,
    sortByArrival,
    runFCFS,
    runRoundRobin,
    runRRHRRN,
    runAllAlgorithms,
    computeFcfsDiff,
    buildQuantumSweepList,
    runMultiQuantum,
    generateAnalysis,
    checkExpectedMatch
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Scheduler;
  } else {
    root.CPUSim = root.CPUSim || {};
    root.CPUSim.Scheduler = Scheduler;
  }
})(typeof window !== 'undefined' ? window : globalThis);
