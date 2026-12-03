/* ==========================================================================
   Basic Skills Drills Module (基本功训练营)
   Supports: fraction, truncation, growth, graphic_cue, verbal_cue
   ========================================================================== */

(function (global) {
  'use strict';

  const DRILL_META = [
    {
      type: 'fraction',
      title: '百化分条件反射',
      badge: '资料分析基本功',
      icon: '⅓',
      iconBg: '#eef3fb',
      iconColor: '#234785',
      desc: '高频百分数与 1/n 极速互测，建立“看到 14.3% 瞬间想到 1/7”的条件反射。'
    },
    {
      type: 'truncation',
      title: '截位直除速算',
      badge: '资料分析基本功',
      icon: '÷',
      iconBg: '#edf8f3',
      iconColor: '#1f7a5c',
      desc: '实战演练“选项首位不同截两位，首位相同截三位”，摆脱死算拖慢节奏。'
    },
    {
      type: 'growth',
      title: '增长量 / 基期速算',
      badge: '资料分析核心',
      icon: 'Δ',
      iconBg: '#fdf6e7',
      iconColor: '#b7791f',
      desc: '灵活套用百化分 A/(n+1) 与 A/(n-1) 秒算增长量与基期量，提速 3 倍。'
    },
    {
      type: 'graphic_cue',
      title: '图推特征图 3 秒速判',
      badge: '图形推理基本功',
      icon: '❖',
      iconBg: '#f4eefc',
      iconColor: '#5b3ea8',
      desc: '见图知规律：看日/田字变形想一笔画，看黑白块想平移/叠加，形成第一反应。'
    },
    {
      type: 'verbal_cue',
      title: '言语关联词与行文速判',
      badge: '言语理解基本功',
      icon: '文',
      iconBg: '#fdf0ef',
      iconColor: '#c83e37',
      desc: '一眼识别转折、因果、对策、并列等行文信号词，精准定位文段重点句。'
    }
  ];

  const DRILL_LABEL_MAP = {};
  DRILL_META.forEach(function (d) {
    DRILL_LABEL_MAP[d.type] = d.title;
  });

  const state = {
    container: null,
    history: { sessions: [], bests: {} },
    count: 10,
    phase: 'lobby', // lobby | active | summary
    activeType: null,
    activeTitle: '',
    items: [],
    index: 0,
    answers: [], // {item, selected, isCorrect, timeSec}
    streak: 0,
    maxStreak: 0,
    locked: false,
    startTimeMs: 0,
    itemStartMs: 0,
    elapsedSec: 0,
    timerId: null,
    recordResult: null,
    keyHandler: null
  };

  function esc(str) {
    return global.App ? global.App.escapeHtml(str) : String(str || '');
  }

  function cleanup() {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
    if (state.keyHandler) {
      document.removeEventListener('keydown', state.keyHandler);
      state.keyHandler = null;
    }
  }

  async function render(container, params) {
    cleanup();
    state.container = container;
    state.phase = 'lobby';
    state.recordResult = null;

    if (params && params.autoStartType) {
      await startDrill(params.autoStartType, params.count || state.count);
      return;
    }

    container.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>正在加载基本功训练记录...</p></div>';
    try {
      const data = await global.App.api('/api/drills/history');
      state.history = {
        sessions: Array.isArray(data.sessions) ? data.sessions : [],
        bests: data.bests && typeof data.bests === 'object' ? data.bests : {}
      };
    } catch (e) {
      state.history = { sessions: [], bests: {} };
    }
    renderLobby();
  }

  function renderLobby() {
    if (!state.container) return;
    const bests = state.history.bests || {};
    const sessions = state.history.sessions || [];

    const cardsHtml = DRILL_META.map(function (d) {
      const b = bests[d.type];
      const bestText = b && b.attempts
        ? '最佳正确率 <strong>' + Number(b.best_accuracy || 0).toFixed(0) + '%</strong> · 最快 <strong>' + Number(b.best_avg_time || 0).toFixed(1) + 's/题</strong>（练过 ' + b.attempts + ' 次）'
        : '尚无训练记录，建议每日 5 分钟热身';
      return (
        '<div class="drill-type-card">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
            '<div class="drill-card-icon" style="background:' + d.iconBg + ';color:' + d.iconColor + ';">' + esc(d.icon) + '</div>' +
            '<span class="badge badge-neutral">' + esc(d.badge) + '</span>' +
          '</div>' +
          '<h3 class="drill-card-title">' + esc(d.title) + '</h3>' +
          '<p class="drill-card-desc">' + esc(d.desc) + '</p>' +
          '<div class="drill-best-row"><span>' + bestText + '</span></div>' +
          '<button class="btn btn-primary" data-start-drill="' + esc(d.type) + '">开始速训 →</button>' +
        '</div>'
      );
    }).join('');

    const countPills = [5, 10, 15, 20].map(function (c) {
      return '<button class="pill-tab' + (state.count === c ? ' active' : '') + '" data-drill-count="' + c + '">' + c + ' 题</button>';
    }).join('');

    let historyHtml = '';
    if (sessions.length > 0) {
      const rows = sessions.slice(0, 8).map(function (s) {
        const dt = s.drill_type || s.type || '';
        const name = DRILL_LABEL_MAP[dt] || dt;
        const acc = s.total ? Math.round((s.correct / s.total) * 100) : Math.round(s.accuracy || 0);
        const badgeCls = acc >= 85 ? 'badge-jade' : (acc >= 60 ? 'badge-gold' : 'badge-cinnabar');
        return (
          '<tr>' +
            '<td><strong>' + esc(name) + '</strong></td>' +
            '<td>' + esc(s.correct) + ' / ' + esc(s.total) + '</td>' +
            '<td><span class="badge ' + badgeCls + '">' + acc + '%</span></td>' +
            '<td>' + Number(s.avg_time_sec || 0).toFixed(1) + ' 秒/题</td>' +
            '<td style="color:var(--ink-muted)">' + esc(global.App.formatDate(s.created_at)) + '</td>' +
          '</tr>'
        );
      }).join('');
      historyHtml =
        '<div class="card">' +
          '<div class="card-header"><h3 class="card-title">最近基本功训练记录</h3></div>' +
          '<div style="overflow-x:auto;">' +
            '<table class="data-table">' +
              '<thead><tr><th>训练项目</th><th>答对/题数</th><th>正确率</th><th>均题用时</th><th>时间</th></tr></thead>' +
              '<tbody>' + rows + '</tbody>' +
            '</table>' +
          '</div>' +
        '</div>';
    } else {
      historyHtml =
        '<div class="empty-state">' +
          '<div class="empty-state-icon">⚡</div>' +
          '<h3>还没有基本功速训记录</h3>' +
          '<p>每天刷题前花 3-5 分钟练一组“百化分”或“特征图速判”，考场提速立竿见影。</p>' +
        '</div>';
    }

    state.container.innerHTML =
      '<div class="container-max">' +
        '<div class="card card-compact" style="margin-bottom:18px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">' +
          '<div>' +
            '<strong style="font-size:15px;">选择每组训练题量</strong>' +
            '<span style="color:var(--ink-muted);margin-left:8px;font-size:13px;">支持键盘 A/B/C/D 或 1/2/3/4 极速作答，Enter 进入下一题</span>' +
          '</div>' +
          '<div class="pill-tabs">' + countPills + '</div>' +
        '</div>' +
        '<div class="drill-cards-grid">' + cardsHtml + '</div>' +
        historyHtml +
      '</div>';

    state.container.querySelectorAll('[data-drill-count]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.count = Number(btn.getAttribute('data-drill-count')) || 10;
        renderLobby();
      });
    });

    state.container.querySelectorAll('[data-start-drill]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const type = btn.getAttribute('data-start-drill');
        startDrill(type, state.count);
      });
    });
  }

  async function startDrill(type, count) {
    cleanup();
    if (!state.container) return;
    state.container.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>正在生成速训题目...</p></div>';

    try {
      const qCount = count || state.count || 10;
      const data = await global.App.api('/api/drills/generate?type=' + encodeURIComponent(type) + '&count=' + qCount);
      const items = Array.isArray(data.items) ? data.items : [];
      if (items.length === 0) {
        global.App.toast('该训练项暂无可用题目', 'error');
        renderLobby();
        return;
      }

      state.phase = 'active';
      state.activeType = type;
      state.activeTitle = data.title || DRILL_LABEL_MAP[type] || '基本功速训';
      state.items = items;
      state.index = 0;
      state.answers = [];
      state.streak = 0;
      state.maxStreak = 0;
      state.locked = false;
      state.startTimeMs = Date.now();
      state.itemStartMs = Date.now();
      state.elapsedSec = 0;

      state.timerId = setInterval(function () {
        state.elapsedSec = Math.floor((Date.now() - state.startTimeMs) / 1000);
        const timerEl = document.getElementById('drill-timer-val');
        if (timerEl) {
          timerEl.textContent = global.App.formatSeconds(state.elapsedSec);
        }
      }, 250);

      state.keyHandler = function (e) {
        if (state.phase !== 'active') return;
        const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

        const keyUpper = (e.key || '').toUpperCase();
        const keyMap = { '1': 'A', '2': 'B', '3': 'C', '4': 'D', 'A': 'A', 'B': 'B', 'C': 'C', 'D': 'D' };
        if (!state.locked && keyMap[keyUpper]) {
          e.preventDefault();
          selectOption(keyMap[keyUpper]);
        } else if (state.locked && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          nextItem();
        }
      };
      document.addEventListener('keydown', state.keyHandler);

      renderActiveItem();
    } catch (err) {
      global.App.toast('加载训练失败：' + err.message, 'error');
      renderLobby();
    }
  }

  function renderActiveItem() {
    if (!state.container) return;
    const item = state.items[state.index];
    const total = state.items.length;
    const pct = Math.round(((state.index + (state.locked ? 1 : 0)) / total) * 100);
    const currentRecord = state.locked ? state.answers[state.answers.length - 1] : null;

    const svgCell = item.svg || item.example_svg || null;
    const svgHtml = svgCell && global.SvgGraphics
      ? '<div class="drill-svg-preview">' + global.SvgGraphics.renderCell(svgCell, 130) + '</div>'
      : '';

    const options = Array.isArray(item.options) ? item.options : [];
    const optionsHtml = options.map(function (opt, idx) {
      const optKey = typeof opt === 'object' ? (opt.key || ['A', 'B', 'C', 'D'][idx]) : ['A', 'B', 'C', 'D'][idx];
      const optText = typeof opt === 'object' ? (opt.text || '') : String(opt);
      let cls = 'drill-opt-btn';
      if (state.locked && currentRecord) {
        if (optKey === item.answer) cls += ' correct';
        else if (optKey === currentRecord.selected && !currentRecord.isCorrect) cls += ' wrong';
      }
      return (
        '<button class="' + cls + '" data-drill-opt="' + esc(optKey) + '"' + (state.locked ? ' disabled' : '') + '>' +
          '<span class="drill-opt-key">' + esc(optKey) + '</span>' +
          '<span>' + esc(optText) + '</span>' +
        '</button>'
      );
    }).join('');

    let feedbackHtml = '';
    if (state.locked && currentRecord) {
      const ok = currentRecord.isCorrect;
      const tipText = item.tip || '';
      const expText = item.explanation || '';
      feedbackHtml =
        '<div class="drill-feedback-box ' + (ok ? 'ok' : 'bad') + '">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">' +
            '<strong style="font-size:15px;color:' + (ok ? 'var(--jade)' : 'var(--cinnabar)') + ';">' +
              (ok ? '✓ 反应精准！' : '✕ 正确答案：' + esc(item.answer) + (item.answer_text ? '（' + esc(item.answer_text) + '）' : '')) +
            '</strong>' +
            '<span style="font-size:12.5px;color:var(--ink-muted);">本题用时 ' + currentRecord.timeSec.toFixed(1) + 's</span>' +
          '</div>' +
          (expText ? '<div style="font-size:13.5px;margin-bottom:4px;"><strong>速解思路：</strong>' + esc(expText) + '</div>' : '') +
          (tipText ? '<div style="font-size:13px;color:var(--gold);"><strong>💡 记忆口诀 / 技巧：</strong>' + esc(tipText) + '</div>' : '') +
        '</div>' +
        '<div style="display:flex;justify-content:flex-end;">' +
          '<button class="btn btn-primary btn-lg" id="drill-next-btn">' +
            (state.index + 1 >= total ? '查看训练成绩单 →' : '下一题 (Enter) →') +
          '</button>' +
        '</div>';
    }

    state.container.innerHTML =
      '<div class="drill-arena">' +
        '<div class="drill-hud">' +
          '<div style="display:flex;align-items:center;gap:10px;">' +
            '<button class="btn btn-outline btn-sm" id="drill-exit-btn">← 退出</button>' +
            '<strong style="font-size:16px;">' + esc(state.activeTitle) + '</strong>' +
          '</div>' +
          '<div class="drill-hud-metrics">' +
            '<span class="hud-pill">第 ' + (state.index + 1) + ' / ' + total + ' 题</span>' +
            '<span class="hud-pill streak">🔥 连对 ' + state.streak + '</span>' +
            '<span class="hud-pill">⏱ <span id="drill-timer-val">' + global.App.formatSeconds(state.elapsedSec) + '</span></span>' +
          '</div>' +
        '</div>' +
        '<div class="progress-track" style="margin-bottom:16px;"><div class="progress-fill" style="width:' + pct + '%;"></div></div>' +
        '<div class="card">' +
          '<div class="drill-prompt-box">' +
            '<div class="drill-prompt-main">' + esc(item.prompt || '') + '</div>' +
            (item.sub_prompt ? '<div class="drill-prompt-sub">' + esc(item.sub_prompt) + '</div>' : '') +
            svgHtml +
          '</div>' +
          '<div class="drill-options-grid">' + optionsHtml + '</div>' +
          feedbackHtml +
        '</div>' +
      '</div>';

    const exitBtn = document.getElementById('drill-exit-btn');
    if (exitBtn) {
      exitBtn.addEventListener('click', function () {
        cleanup();
        render(state.container);
      });
    }

    state.container.querySelectorAll('[data-drill-opt]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectOption(btn.getAttribute('data-drill-opt'));
      });
    });

    const nextBtn = document.getElementById('drill-next-btn');
    if (nextBtn) {
      nextBtn.addEventListener('click', nextItem);
    }
  }

  function selectOption(optKey) {
    if (state.locked || state.phase !== 'active') return;
    state.locked = true;
    const item = state.items[state.index];
    const timeSec = Math.max(0.2, (Date.now() - state.itemStartMs) / 1000);
    const isCorrect = String(optKey).toUpperCase() === String(item.answer).toUpperCase();

    if (isCorrect) {
      state.streak += 1;
      if (state.streak > state.maxStreak) state.maxStreak = state.streak;
    } else {
      state.streak = 0;
    }

    state.answers.push({
      item: item,
      selected: optKey,
      isCorrect: isCorrect,
      timeSec: timeSec
    });

    renderActiveItem();
  }

  async function nextItem() {
    if (state.index + 1 >= state.items.length) {
      await finishDrill();
      return;
    }
    state.index += 1;
    state.locked = false;
    state.itemStartMs = Date.now();
    renderActiveItem();
  }

  async function finishDrill() {
    cleanup();
    state.phase = 'summary';
    const total = state.answers.length;
    const correct = state.answers.filter(function (a) { return a.isCorrect; }).length;
    const totalTime = state.answers.reduce(function (s, a) { return s + a.timeSec; }, 0);
    const avgTime = total > 0 ? Number((totalTime / total).toFixed(2)) : 0;

    try {
      state.recordResult = await global.App.api('/api/drills/record', {
        method: 'POST',
        body: JSON.stringify({
          drill_type: state.activeType,
          total: total,
          correct: correct,
          avg_time_sec: avgTime
        })
      });
    } catch (e) {
      state.recordResult = null;
    }

    renderSummary(total, correct, totalTime, avgTime);
  }

  function renderSummary(total, correct, totalTime, avgTime) {
    if (!state.container) return;
    const acc = total > 0 ? Math.round((correct / total) * 100) : 0;
    const missed = state.answers.filter(function (a) { return !a.isCorrect; });
    const rec = state.recordResult || {};

    let missedHtml = '';
    if (missed.length > 0) {
      missedHtml =
        '<div class="card" style="margin-top:16px;">' +
          '<h3 class="section-title">本次错题即时巩固（共 ' + missed.length + ' 题）</h3>' +
          missed.map(function (m) {
            const it = m.item;
            const svgCell = it.svg || it.example_svg || null;
            return (
              '<div class="diag-item" style="border-left:3.5px solid var(--cinnabar);">' +
                '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">' +
                  '<strong>' + esc(it.prompt) + (it.sub_prompt ? ' · ' + esc(it.sub_prompt) : '') + '</strong>' +
                  '<span class="badge badge-cinnabar">选了 ' + esc(m.selected) + ' · 正解 ' + esc(it.answer) + (it.answer_text ? '（' + esc(it.answer_text) + '）' : '') + '</span>' +
                '</div>' +
                (svgCell && global.SvgGraphics ? '<div style="margin:8px 0;">' + global.SvgGraphics.renderCell(svgCell, 88) + '</div>' : '') +
                (it.explanation ? '<div style="font-size:13px;margin-top:5px;color:var(--ink-secondary);">' + esc(it.explanation) + '</div>' : '') +
                (it.tip ? '<div style="font-size:12.5px;margin-top:4px;color:var(--gold);">💡 ' + esc(it.tip) + '</div>' : '') +
              '</div>'
            );
          }).join('') +
        '</div>';
    } else {
      missedHtml =
        '<div class="card" style="margin-top:16px;text-align:center;background:var(--jade-soft);border-color:var(--jade-border);">' +
          '<strong style="font-size:16px;color:var(--jade);">🎉 全部答对！你的条件反射已经非常扎实！</strong>' +
          '<p style="margin:6px 0 0;color:var(--ink-secondary);font-size:13.5px;">继续保持节奏，尝试把均题用时压缩到 3 秒以内。</p>' +
        '</div>';
    }

    state.container.innerHTML =
      '<div class="drill-arena">' +
        '<div class="card">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;flex-wrap:wrap;gap:10px;">' +
            '<div>' +
              '<span class="badge badge-indigo">训练完成</span>' +
              '<h2 style="margin:6px 0 0;font-size:20px;">' + esc(state.activeTitle) + '</h2>' +
            '</div>' +
            '<div style="display:flex;gap:10px;">' +
              '<button class="btn btn-outline" id="drill-back-lobby">返回训练营</button>' +
              '<button class="btn btn-primary" id="drill-replay-btn">再来一组 →</button>' +
            '</div>' +
          '</div>' +
          '<div class="stats-grid" style="grid-template-columns:repeat(4,1fr);margin-bottom:0;">' +
            '<div class="stat-card"><span class="stat-label">本组正确率</span><span class="stat-value ' + (acc >= 80 ? 'jade' : 'cinnabar') + '">' + acc + '%</span><span class="stat-foot">答对 ' + correct + ' / ' + total + ' 题</span></div>' +
            '<div class="stat-card"><span class="stat-label">均题用时</span><span class="stat-value indigo">' + avgTime.toFixed(1) + 's</span><span class="stat-foot">总用时 ' + totalTime.toFixed(1) + 's</span></div>' +
            '<div class="stat-card"><span class="stat-label">最高连对</span><span class="stat-value gold">' + state.maxStreak + '</span><span class="stat-foot">连续精准输出</span></div>' +
            '<div class="stat-card"><span class="stat-label">历史最佳</span><span class="stat-value">' + Number(rec.best_accuracy || acc).toFixed(0) + '%</span><span class="stat-foot">最快 ' + Number(rec.best_avg_time || avgTime).toFixed(1) + 's/题</span></div>' +
          '</div>' +
        '</div>' +
        missedHtml +
      '</div>';

    document.getElementById('drill-back-lobby').addEventListener('click', function () {
      render(state.container);
    });
    document.getElementById('drill-replay-btn').addEventListener('click', function () {
      startDrill(state.activeType, state.count);
    });
  }

  global.DrillsModule = {
    render: render,
    cleanup: cleanup
  };
})(window);
