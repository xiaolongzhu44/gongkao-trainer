/* ==========================================================================
   Xingce Module Practice & Post-Quiz Methodology Diagnosis (quiz.js)
   ========================================================================== */

(function (global) {
  'use strict';

  const MODULE_META = {
    data_analysis: {
      icon: '📊',
      desc: '文字/表格/图表综合材料，主攻百化分、截位直除与两期比重速算。'
    },
    graphic_reasoning: {
      icon: '❖',
      desc: '位置/样式/属性/数量与分组分类，强化特征图 3 秒破题能力。'
    },
    logic_judgment: {
      icon: '⚖',
      desc: '翻译推理、加强削弱、类比推理与定义判断，严守逻辑规则。'
    },
    verbal: {
      icon: '📖',
      desc: '中心理解、逻辑填空与语句排序，抓关联词与行文脉络。'
    },
    quant: {
      icon: '∑',
      desc: '工程/行程/经济/容斥/排列组合，主攻赋值法与数字特性秒杀。'
    },
    common_sense: {
      icon: '🏛',
      desc: '政治理论、时政、法律、经济与科技常识，善用关键词排除法。'
    }
  };

  const MISTAKE_REASONS = [
    '审题陷阱',
    '公式混淆',
    '计算失误',
    '规律漏看',
    '概念不清',
    '耗时过长'
  ];

  const state = {
    container: null,
    modules: [],
    selectedModule: 'data_analysis',
    selectedSubTopic: '',
    selectedDifficulty: '',
    selectedCount: 5,
    selectedMode: 'practice',
    phase: 'setup', // setup | active | report

    // Active session
    sessionId: null,
    activeModule: null,
    activeModuleName: '',
    activeMode: 'practice',
    questions: [],
    materials: {},
    currentIndex: 0,
    selections: {}, // {qid: 'A'|'B'|'C'|'D'}
    timeSpent: {}, // {qid: seconds_float}
    cueRevealed: {}, // {qid: bool}
    scratchpadText: '',
    showScratchpad: false,
    questionEnteredAt: 0,
    totalStartAt: 0,
    timerId: null,
    keyHandler: null,

    // Report
    report: null,
    reportFilter: 'wrong' // wrong | all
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

  function renderMaterialHtml(mat, compact) {
    if (!mat) return '';
    const tipsHtml = Array.isArray(mat.reading_tips) && mat.reading_tips.length
      ? '<details class="reading-tips-box"' + (compact ? '' : ' open') + '>' +
          '<summary>🧭 结构阅读提示（先看时间、主体、单位）</summary>' +
          '<ul>' + mat.reading_tips.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' +
        '</details>'
      : '';

    let tableHtml = '';
    if (mat.table && Array.isArray(mat.table.headers) && Array.isArray(mat.table.rows)) {
      tableHtml =
        '<div class="material-table-wrap">' +
          (mat.table.caption ? '<div class="material-table-caption">' + esc(mat.table.caption) + '</div>' : '') +
          '<table class="material-table">' +
            '<thead><tr>' + mat.table.headers.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead>' +
            '<tbody>' +
              mat.table.rows.map(function (row) {
                return '<tr>' + row.map(function (cell) { return '<td>' + esc(cell) + '</td>'; }).join('') + '</tr>';
              }).join('') +
            '</tbody>' +
          '</table>' +
        '</div>';
    }

    const chartHtml = mat.chart && global.SvgGraphics
      ? global.SvgGraphics.renderChart(mat.chart)
      : '';

    return (
      '<div class="material-title">' + esc(mat.title || '统计材料') + '</div>' +
      tipsHtml +
      (mat.text ? '<div class="material-text">' + esc(mat.text) + '</div>' : '') +
      tableHtml +
      chartHtml
    );
  }

  function renderMethodologyCardHtml(detail) {
    if (!detail) return '';
    const steps = Array.isArray(detail.methodology_steps) ? detail.methodology_steps : [];
    const stepsHtml = steps.length
      ? '<ol class="teach-steps-list">' + steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>'
      : '<div style="color:var(--ink-muted);">暂无分步解析</div>';

    return (
      '<div class="methodology-teach-card">' +
        '<div style="font-weight:700;font-size:14px;color:var(--indigo);">📘 方法论精讲卡片</div>' +
        (detail.key_cue
          ? '<div class="teach-block"><span class="teach-label cue">1. 审题破题点</span><div>' + esc(detail.key_cue) + '</div></div>'
          : '') +
        '<div class="teach-block"><span class="teach-label steps">2. 标准解题步骤</span>' + stepsHtml + '</div>' +
        (detail.shortcut_tip
          ? '<div class="teach-block"><span class="teach-label shortcut">3. 速解 / 秒杀技巧</span><div>' + esc(detail.shortcut_tip) + '</div></div>'
          : '') +
        (detail.pitfall_warning
          ? '<div class="teach-block"><span class="teach-label pitfall">4. 避坑指南</span><div>' + esc(detail.pitfall_warning) + '</div></div>'
          : '') +
      '</div>'
    );
  }

  async function render(container, params) {
    cleanup();
    state.container = container;
    state.phase = 'setup';

    container.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>正在加载行测题库模块...</p></div>';

    try {
      const data = await global.App.api('/api/modules');
      state.modules = Array.isArray(data.modules) ? data.modules : [];
    } catch (e) {
      state.modules = [];
      global.App.toast('加载模块列表失败：' + e.message, 'error');
    }

    if (params && params.module) {
      state.selectedModule = params.module;
      state.selectedSubTopic = '';
    } else if (state.modules.length > 0 && !state.modules.some(function (m) { return m.id === state.selectedModule; })) {
      state.selectedModule = state.modules[0].id;
    }

    if (params && params.mode) {
      state.selectedMode = params.mode;
    }

    if (params && params.autoStart) {
      await startQuiz({
        module: params.module || state.selectedModule,
        sub_topic: params.sub_topic || '',
        difficulty: params.difficulty || '',
        count: params.count || state.selectedCount,
        mode: params.mode || state.selectedMode,
        question_ids: params.question_ids || undefined
      });
      return;
    }

    renderSetup();
  }

  function renderSetup() {
    if (!state.container) return;
    if (state.modules.length === 0) {
      state.container.innerHTML =
        '<div class="empty-state">' +
          '<div class="empty-state-icon">📚</div>' +
          '<h3>题库尚未就绪</h3>' +
          '<p>未检测到可用的行测题库数据，请检查 data 目录。</p>' +
        '</div>';
      return;
    }

    const activeMod = state.modules.find(function (m) { return m.id === state.selectedModule; }) || state.modules[0];
    state.selectedModule = activeMod.id;

    const cardsHtml = state.modules.map(function (m) {
      const meta = MODULE_META[m.id] || { icon: '📝', desc: '高频考点专项强化训练。' };
      const isSelected = m.id === state.selectedModule;
      const topicsPreview = (m.sub_topics || []).slice(0, 4).map(function (t) {
        return '<span class="badge badge-neutral" style="font-size:11px;">' + esc(t) + '</span>';
      }).join('');
      return (
        '<div class="module-select-card' + (isSelected ? ' selected' : '') + '" data-select-mod="' + esc(m.id) + '">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
            '<span style="font-size:22px;">' + meta.icon + '</span>' +
            '<span class="badge badge-indigo">共 ' + esc(m.total_questions || 0) + ' 题</span>' +
          '</div>' +
          '<div style="font-size:16px;font-weight:700;color:var(--ink-primary);">' + esc(m.name) + '</div>' +
          '<div style="font-size:12.5px;color:var(--ink-secondary);flex:1;">' + esc(meta.desc) + '</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:4px;">' + topicsPreview + '</div>' +
        '</div>'
      );
    }).join('');

    const subTopicOpts = ['<option value="">全部细分考点</option>'].concat(
      (activeMod.sub_topics || []).map(function (st) {
        return '<option value="' + esc(st) + '"' + (state.selectedSubTopic === st ? ' selected' : '') + '>' + esc(st) + '</option>';
      })
    ).join('');

    const diffList = (activeMod.difficulties && activeMod.difficulties.length)
      ? activeMod.difficulties
      : ['基础', '进阶', '高频易错'];
    const diffOpts = ['<option value="">全部难度</option>'].concat(
      diffList.map(function (d) {
        return '<option value="' + esc(d) + '"' + (state.selectedDifficulty === d ? ' selected' : '') + '>' + esc(d) + '</option>';
      })
    ).join('');

    state.container.innerHTML =
      '<div class="container-max">' +
        '<h2 class="section-title">第一步：选择要专项突破的行测模块</h2>' +
        '<div class="module-select-grid">' + cardsHtml + '</div>' +
        '<div class="card">' +
          '<div class="card-header">' +
            '<h3 class="card-title">第二步：设置刷题参数（当前：' + esc(activeMod.name) + '）</h3>' +
            '<span class="badge badge-gold">交卷后自动生成错因分析 + 方法论教学报告</span>' +
          '</div>' +
          '<div class="quiz-config-bar">' +
            '<div class="form-group">' +
              '<label class="form-label" for="quiz-subtopic">细分题型 / 考点</label>' +
              '<select id="quiz-subtopic" class="select">' + subTopicOpts + '</select>' +
            '</div>' +
            '<div class="form-group">' +
              '<label class="form-label" for="quiz-diff">题目难度</label>' +
              '<select id="quiz-diff" class="select">' + diffOpts + '</select>' +
            '</div>' +
            '<div class="form-group">' +
              '<label class="form-label" for="quiz-count">题量</label>' +
              '<select id="quiz-count" class="select">' +
                '<option value="5"' + (state.selectedCount === 5 ? ' selected' : '') + '>5 题（一组精刷）</option>' +
                '<option value="10"' + (state.selectedCount === 10 ? ' selected' : '') + '>10 题（标准专项）</option>' +
                '<option value="15"' + (state.selectedCount === 15 ? ' selected' : '') + '>15 题（高强巩固）</option>' +
                '<option value="999"' + (state.selectedCount === 999 ? ' selected' : '') + '>全部题目</option>' +
              '</select>' +
            '</div>' +
            '<div class="form-group">' +
              '<label class="form-label" for="quiz-mode">练习模式</label>' +
              '<select id="quiz-mode" class="select">' +
                '<option value="practice"' + (state.selectedMode === 'practice' ? ' selected' : '') + '>练习模式（可看思路提示）</option>' +
                '<option value="timed"' + (state.selectedMode === 'timed' ? ' selected' : '') + '>计时模考模式（严格计时）</option>' +
                '<option value="mistakes_only"' + (state.selectedMode === 'mistakes_only' ? ' selected' : '') + '>错题专项重刷（仅待攻克错题）</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;align-items:center;justify-content:space-between;margin-top:18px;padding-top:14px;border-top:1px solid var(--border-color);flex-wrap:wrap;gap:10px;">' +
            '<div style="font-size:13px;color:var(--ink-muted);">💡 提示：资料分析自动启用左右分屏对照模式，图形推理全程高清矢量渲染。</div>' +
            '<button id="start-quiz-btn" class="btn btn-primary btn-lg">开始刷题 →</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    state.container.querySelectorAll('[data-select-mod]').forEach(function (card) {
      card.addEventListener('click', function () {
        state.selectedModule = card.getAttribute('data-select-mod');
        state.selectedSubTopic = '';
        renderSetup();
      });
    });

    document.getElementById('quiz-subtopic').addEventListener('change', function (e) {
      state.selectedSubTopic = e.target.value;
    });
    document.getElementById('quiz-diff').addEventListener('change', function (e) {
      state.selectedDifficulty = e.target.value;
    });
    document.getElementById('quiz-count').addEventListener('change', function (e) {
      state.selectedCount = Number(e.target.value) || 5;
    });
    document.getElementById('quiz-mode').addEventListener('change', function (e) {
      state.selectedMode = e.target.value;
    });

    document.getElementById('start-quiz-btn').addEventListener('click', function () {
      startQuiz({
        module: state.selectedModule,
        sub_topic: state.selectedSubTopic || undefined,
        difficulty: state.selectedDifficulty || undefined,
        count: state.selectedCount,
        mode: state.selectedMode
      });
    });
  }

  async function startQuiz(payload) {
    cleanup();
    if (!state.container) return;
    state.container.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>正在智能组卷...</p></div>';

    try {
      const data = await global.App.api('/api/quiz/generate', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      const qs = Array.isArray(data.questions) ? data.questions : [];
      if (qs.length === 0) {
        global.App.toast(
          payload.mode === 'mistakes_only'
            ? '当前筛选下暂无待攻克错题，太棒了！'
            : '当前筛选条件下暂无匹配题目，请放宽筛选重试。',
          'info'
        );
        renderSetup();
        return;
      }

      state.phase = 'active';
      state.sessionId = data.session_id;
      state.activeModule = data.module || payload.module;
      state.activeModuleName = data.module_name || (qs[0] && qs[0].module_name) || '行测刷题';
      state.activeMode = data.mode || payload.mode || 'practice';
      state.questions = qs;
      state.materials = data.materials || {};
      state.currentIndex = 0;
      state.selections = {};
      state.timeSpent = {};
      state.cueRevealed = {};
      state.scratchpadText = '';
      state.showScratchpad = state.activeModule === 'data_analysis' || state.activeModule === 'quant';
      state.totalStartAt = Date.now();
      state.questionEnteredAt = Date.now();

      qs.forEach(function (q) {
        state.timeSpent[q.id] = 0;
      });

      state.timerId = setInterval(updateTimersUI, 250);
      state.keyHandler = handleQuizKeydown;
      document.addEventListener('keydown', state.keyHandler);

      renderActiveQuestion();
    } catch (err) {
      global.App.toast('组卷失败：' + err.message, 'error');
      renderSetup();
    }
  }

  function flushCurrentQuestionTime() {
    const q = state.questions[state.currentIndex];
    if (!q || !state.questionEnteredAt) return;
    const now = Date.now();
    const delta = Math.max(0, (now - state.questionEnteredAt) / 1000);
    state.timeSpent[q.id] = (state.timeSpent[q.id] || 0) + delta;
    state.questionEnteredAt = now;
  }

  function getCurrentQuestionSec() {
    const q = state.questions[state.currentIndex];
    if (!q) return 0;
    const base = state.timeSpent[q.id] || 0;
    const live = state.questionEnteredAt ? Math.max(0, (Date.now() - state.questionEnteredAt) / 1000) : 0;
    return base + live;
  }

  function updateTimersUI() {
    if (state.phase !== 'active') return;
    const q = state.questions[state.currentIndex];
    if (!q) return;

    const totalSec = Math.floor((Date.now() - state.totalStartAt) / 1000);
    const qSec = Math.floor(getCurrentQuestionSec());
    const target = Number(q.target_seconds) || 60;

    const totalEl = document.getElementById('quiz-total-timer');
    if (totalEl) totalEl.textContent = global.App.formatSeconds(totalSec);

    const qEl = document.getElementById('quiz-q-timer');
    const qPill = document.getElementById('quiz-q-timer-pill');
    if (qEl) qEl.textContent = qSec + 's / 目标 ' + target + 's';
    if (qPill) {
      qPill.classList.remove('warn', 'over');
      if (qSec > target) qPill.classList.add('over');
      else if (qSec >= target * 0.8) qPill.classList.add('warn');
    }
  }

  function handleQuizKeydown(e) {
    if (state.phase !== 'active') return;
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    const key = (e.key || '').toUpperCase();
    if (['A', 'B', 'C', 'D'].indexOf(key) !== -1) {
      e.preventDefault();
      const q = state.questions[state.currentIndex];
      if (q) {
        state.selections[q.id] = key;
        renderActiveQuestion();
      }
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goToQuestion(state.currentIndex + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goToQuestion(state.currentIndex - 1);
    }
  }

  function goToQuestion(idx) {
    if (idx < 0 || idx >= state.questions.length) return;
    flushCurrentQuestionTime();
    state.currentIndex = idx;
    state.questionEnteredAt = Date.now();
    renderActiveQuestion();
  }

  function renderActiveQuestion() {
    if (!state.container) return;
    const q = state.questions[state.currentIndex];
    const total = state.questions.length;
    const answeredCount = Object.keys(state.selections).length;
    const pct = Math.round((answeredCount / total) * 100);
    const selectedKey = state.selections[q.id] || '';
    const material = q.material_id ? state.materials[q.material_id] : null;
    const modeLabel = state.activeMode === 'timed' ? '计时模考' : (state.activeMode === 'mistakes_only' ? '错题重刷' : '练习模式');

    const pillsHtml = state.questions.map(function (item, idx) {
      let cls = 'q-pill';
      if (state.selections[item.id]) cls += ' answered';
      if (idx === state.currentIndex) cls += ' current';
      return '<button class="' + cls + '" data-jump-q="' + idx + '">' + (idx + 1) + '</button>';
    }).join('');

    const svgQHtml = q.svg_question && global.SvgGraphics
      ? global.SvgGraphics.renderQuestion(q.svg_question)
      : '';

    const hasSvgOptions = Array.isArray(q.options) && q.options.some(function (o) { return o && o.svg; });
    const optionsHtml = hasSvgOptions
      ? '<div class="options-svg-grid">' +
          q.options.map(function (opt) {
            const isSel = selectedKey === opt.key;
            return (
              '<button class="option-item option-svg-card' + (isSel ? ' selected' : '') + '" data-pick-opt="' + esc(opt.key) + '">' +
                '<div style="display:flex;align-items:center;gap:6px;width:100%;justify-content:center;">' +
                  '<span class="option-key-badge">' + esc(opt.key) + '</span>' +
                  (opt.text ? '<span style="font-size:13px;font-weight:600;">' + esc(opt.text) + '</span>' : '') +
                '</div>' +
                (opt.svg && global.SvgGraphics ? global.SvgGraphics.renderCell(opt.svg, 112) : '') +
              '</button>'
            );
          }).join('') +
        '</div>'
      : '<div class="options-list">' +
          (q.options || []).map(function (opt) {
            const isSel = selectedKey === opt.key;
            return (
              '<button class="option-item' + (isSel ? ' selected' : '') + '" data-pick-opt="' + esc(opt.key) + '">' +
                '<span class="option-key-badge">' + esc(opt.key) + '</span>' +
                '<span class="option-text">' + esc(opt.text || '') + '</span>' +
              '</button>'
            );
          }).join('') +
        '</div>';

    const cueAllowed = state.activeMode !== 'timed' && q.key_cue;
    const cueOpen = Boolean(state.cueRevealed[q.id]);
    const cueHtml = cueAllowed && cueOpen
      ? '<div class="cue-hint-box"><strong>🧭 破题思路提示（不剧透答案）：</strong>' + esc(q.key_cue) + '</div>'
      : '';

    const scratchpadHtml =
      '<div class="scratchpad-box">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">' +
          '<button class="btn btn-ghost btn-sm" id="toggle-scratchpad-btn">' +
            (state.showScratchpad ? '▼ 收起速算草稿区' : '▶ 展开速算草稿区（截位/列式）') +
          '</button>' +
          (state.showScratchpad && state.scratchpadText
            ? '<button class="btn btn-ghost btn-sm" id="clear-scratchpad-btn">清空草稿</button>'
            : '') +
        '</div>' +
        (state.showScratchpad
          ? '<textarea id="quiz-scratchpad" class="textarea" rows="3" placeholder="在这里随手列式、写百化分截位，如：5432 / (1 + 14.3%) ≈ 5432 / (8/7)...">' + esc(state.scratchpadText) + '</textarea>'
          : '') +
      '</div>';

    const questionCardHtml =
      '<div class="question-pane">' +
        '<div class="question-meta-row">' +
          '<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">' +
            '<span class="badge badge-indigo">第 ' + (state.currentIndex + 1) + ' / ' + total + ' 题</span>' +
            '<span class="badge badge-neutral">' + esc(q.sub_topic || q.module_name || '') + '</span>' +
            (q.difficulty ? '<span class="badge badge-gold">' + esc(q.difficulty) + '</span>' : '') +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:8px;">' +
            (cueAllowed
              ? '<button class="btn btn-outline btn-sm" id="toggle-cue-btn">' + (cueOpen ? '隐藏思路提示' : '💡 做题思路提示') + '</button>'
              : '') +
            '<span id="quiz-q-timer-pill" class="timer-pill">⏱ <span id="quiz-q-timer">0s / 目标 ' + esc(q.target_seconds || 60) + 's</span></span>' +
          '</div>' +
        '</div>' +
        cueHtml +
        '<div class="question-stem">' + esc(q.stem || '') + '</div>' +
        svgQHtml +
        optionsHtml +
        scratchpadHtml +
        '<div class="quiz-footer-actions">' +
          '<div style="display:flex;gap:8px;">' +
            '<button class="btn btn-outline" id="quiz-prev-btn"' + (state.currentIndex === 0 ? ' disabled' : '') + '>← 上一题</button>' +
            '<button class="btn btn-outline" id="quiz-next-btn"' + (state.currentIndex >= total - 1 ? ' disabled' : '') + '>下一题 →</button>' +
          '</div>' +
          '<button class="btn btn-jade btn-lg" id="quiz-submit-btn">交卷并生成诊断报告 (' + answeredCount + '/' + total + ')</button>' +
        '</div>' +
      '</div>';

    const bodyHtml = material
      ? '<div class="quiz-split-pane">' +
          '<div class="material-pane">' + renderMaterialHtml(material, false) + '</div>' +
          questionCardHtml +
        '</div>'
      : '<div style="max-width:920px;margin:0 auto;">' + questionCardHtml + '</div>';

    state.container.innerHTML =
      '<div class="container-max">' +
        '<div class="quiz-topbar">' +
          '<div class="quiz-topbar-row">' +
            '<div style="display:flex;align-items:center;gap:10px;">' +
              '<button class="btn btn-outline btn-sm" id="quiz-abort-btn">← 返回选模块</button>' +
              '<strong>' + esc(state.activeModuleName) + '</strong>' +
              '<span class="badge badge-indigo">' + esc(modeLabel) + '</span>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:12px;">' +
              '<span style="font-size:13px;color:var(--ink-secondary);">已答 <strong>' + answeredCount + '</strong> / ' + total + '</span>' +
              '<span class="hud-pill">总用时 <span id="quiz-total-timer">00:00</span></span>' +
            '</div>' +
          '</div>' +
          '<div class="quiz-topbar-row">' +
            '<div class="quiz-nav-pills">' + pillsHtml + '</div>' +
          '</div>' +
          '<div class="progress-track" style="height:5px;"><div class="progress-fill" style="width:' + pct + '%;"></div></div>' +
        '</div>' +
        bodyHtml +
      '</div>';

    updateTimersUI();

    document.getElementById('quiz-abort-btn').addEventListener('click', function () {
      cleanup();
      renderSetup();
    });

    state.container.querySelectorAll('[data-jump-q]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        goToQuestion(Number(btn.getAttribute('data-jump-q')));
      });
    });

    state.container.querySelectorAll('[data-pick-opt]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.selections[q.id] = btn.getAttribute('data-pick-opt');
        renderActiveQuestion();
      });
    });

    const cueBtn = document.getElementById('toggle-cue-btn');
    if (cueBtn) {
      cueBtn.addEventListener('click', function () {
        state.cueRevealed[q.id] = !state.cueRevealed[q.id];
        renderActiveQuestion();
      });
    }

    const spToggle = document.getElementById('toggle-scratchpad-btn');
    if (spToggle) {
      spToggle.addEventListener('click', function () {
        state.showScratchpad = !state.showScratchpad;
        renderActiveQuestion();
      });
    }
    const spClear = document.getElementById('clear-scratchpad-btn');
    if (spClear) {
      spClear.addEventListener('click', function () {
        state.scratchpadText = '';
        renderActiveQuestion();
      });
    }
    const spArea = document.getElementById('quiz-scratchpad');
    if (spArea) {
      spArea.addEventListener('input', function (e) {
        state.scratchpadText = e.target.value;
      });
    }

    document.getElementById('quiz-prev-btn').addEventListener('click', function () {
      goToQuestion(state.currentIndex - 1);
    });
    document.getElementById('quiz-next-btn').addEventListener('click', function () {
      goToQuestion(state.currentIndex + 1);
    });
    document.getElementById('quiz-submit-btn').addEventListener('click', submitQuiz);
  }

  async function submitQuiz() {
    flushCurrentQuestionTime();
    const unanswered = state.questions.filter(function (q) { return !state.selections[q.id]; }).length;
    if (unanswered > 0) {
      const ok = window.confirm('还有 ' + unanswered + ' 道题尚未作答，确定现在交卷并查看错题诊断吗？');
      if (!ok) {
        state.questionEnteredAt = Date.now();
        return;
      }
    }

    cleanup();
    if (!state.container) return;
    state.container.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>正在批改并生成错题诊断与方法论报告...</p></div>';

    const answersPayload = state.questions.map(function (q) {
      return {
        question_id: q.id,
        selected: state.selections[q.id] || '',
        time_spent_sec: Math.max(1, Math.round(state.timeSpent[q.id] || 1))
      };
    });

    try {
      const report = await global.App.api('/api/quiz/submit', {
        method: 'POST',
        body: JSON.stringify({
          module: state.activeModule,
          mode: state.activeMode,
          answers: answersPayload
        })
      });
      state.phase = 'report';
      state.report = report;
      const hasWrong = (report.details || []).some(function (d) { return !d.is_correct; });
      state.reportFilter = hasWrong ? 'wrong' : 'all';
      if (global.App && global.App.refreshSidebarBadges) {
        global.App.refreshSidebarBadges();
      }
      renderReport();
    } catch (err) {
      global.App.toast('交卷失败：' + err.message, 'error');
      renderSetup();
    }
  }

  function renderScoreRing(pct) {
    const radius = 58;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference * (1 - Math.max(0, Math.min(100, pct)) / 100);
    const strokeColor = pct >= 80 ? '#1f7a5c' : (pct >= 60 ? '#b7791f' : '#c83e37');
    return (
      '<div class="score-ring-wrap">' +
        '<svg viewBox="0 0 140 140" width="150" height="150">' +
          '<circle cx="70" cy="70" r="' + radius + '" fill="none" stroke="#ece8df" stroke-width="11" />' +
          '<circle cx="70" cy="70" r="' + radius + '" fill="none" stroke="' + strokeColor + '" stroke-width="11" stroke-linecap="round"' +
          ' stroke-dasharray="' + circumference.toFixed(1) + '" stroke-dashoffset="' + offset.toFixed(1) + '"' +
          ' transform="rotate(-90 70 70)" />' +
        '</svg>' +
        '<div class="score-ring-center">' +
          '<span class="score-ring-pct" style="color:' + strokeColor + ';">' + Math.round(pct) + '%</span>' +
          '<span class="score-ring-lbl">本组正确率</span>' +
        '</div>' +
      '</div>'
    );
  }

  function renderReport() {
    if (!state.container || !state.report) return;
    const rep = state.report;
    const details = Array.isArray(rep.details) ? rep.details : [];
    const materials = rep.materials || state.materials || {};
    const accPct = rep.accuracy !== undefined ? Number(rep.accuracy) : (rep.total ? (rep.correct / rep.total) * 100 : 0);
    const wrongCount = details.filter(function (d) { return !d.is_correct; }).length;

    // Time Diagnosis
    const td = rep.time_diagnosis || {};
    const overtimeIds = Array.isArray(td.overtime_ids) ? td.overtime_ids : [];
    const fastWrongIds = Array.isArray(td.fast_wrong_ids) ? td.fast_wrong_ids : [];

    const idToNum = {};
    details.forEach(function (d, idx) { idToNum[d.question_id] = idx + 1; });

    const timeBadgesHtml =
      (overtimeIds.length
        ? '<div style="margin-top:8px;font-size:13px;"><strong>⏱ 超时题：</strong>' +
            overtimeIds.map(function (qid) {
              return '<button class="pill-tab" style="padding:2px 10px;margin:2px;" data-scroll-qid="' + esc(qid) + '">第 ' + (idToNum[qid] || qid) + ' 题</button>';
            }).join('') +
          '</div>'
        : '') +
      (fastWrongIds.length
        ? '<div style="margin-top:8px;font-size:13px;"><strong>⚡ 秒错/粗心题：</strong>' +
            fastWrongIds.map(function (qid) {
              return '<button class="pill-tab" style="padding:2px 10px;margin:2px;border-color:var(--cinnabar-border);color:var(--cinnabar);" data-scroll-qid="' + esc(qid) + '">第 ' + (idToNum[qid] || qid) + ' 题</button>';
            }).join('') +
          '</div>'
        : '');

    // Weak sub-topics
    const weakList = Array.isArray(rep.weak_subtopics) ? rep.weak_subtopics : [];
    const weakHtml = weakList.length
      ? weakList.map(function (w) {
          return (
            '<div class="diag-item">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
                '<strong>' + esc(w.sub_topic) + '</strong>' +
                '<span class="badge badge-cinnabar">错 ' + esc(w.wrong) + ' / ' + esc(w.total) + ' 题</span>' +
              '</div>' +
              (w.advice ? '<div style="font-size:12.5px;color:var(--ink-secondary);margin-top:5px;">💡 提分建议：' + esc(w.advice) + '</div>' : '') +
            '</div>'
          );
        }).join('')
      : '<div class="diag-item" style="background:var(--jade-soft);border-color:var(--jade-border);color:var(--jade);font-weight:600;">✓ 本次没有明显薄弱考点，继续保持高正确率！</div>';

    // Filtered review items
    const filteredDetails = state.reportFilter === 'wrong'
      ? details.filter(function (d) { return !d.is_correct; })
      : details;

    const reviewCardsHtml = filteredDetails.length === 0
      ? '<div class="empty-state"><div class="empty-state-icon">🎯</div><h3>本组全对，暂无错题！</h3><p>切换到“全部题目”可以复习每道题的速解技巧与避坑指南。</p></div>'
      : filteredDetails.map(function (d) {
          const qNum = idToNum[d.question_id] || '';
          const mat = d.material_id ? materials[d.material_id] : null;
          const isOvertime = d.time_spent_sec > (d.target_seconds || 60);
          const hasSvgOpts = Array.isArray(d.options) && d.options.some(function (o) { return o && o.svg; });

          const optsHtml = hasSvgOpts
            ? '<div class="options-svg-grid">' +
                d.options.map(function (opt) {
                  let cls = 'option-item option-svg-card';
                  if (opt.key === d.answer) cls += ' correct';
                  else if (opt.key === d.selected && !d.is_correct) cls += ' wrong';
                  return (
                    '<div class="' + cls + '" style="cursor:default;">' +
                      '<span class="option-key-badge">' + esc(opt.key) + '</span>' +
                      (opt.svg && global.SvgGraphics ? global.SvgGraphics.renderCell(opt.svg, 98) : '') +
                    '</div>'
                  );
                }).join('') +
              '</div>'
            : '<div class="options-list">' +
                (d.options || []).map(function (opt) {
                  let cls = 'option-item';
                  if (opt.key === d.answer) cls += ' correct';
                  else if (opt.key === d.selected && !d.is_correct) cls += ' wrong';
                  return (
                    '<div class="' + cls + '" style="cursor:default;">' +
                      '<span class="option-key-badge">' + esc(opt.key) + '</span>' +
                      '<span class="option-text">' + esc(opt.text || '') + '</span>' +
                    '</div>'
                  );
                }).join('') +
              '</div>';

          // Mistake attribution editor for wrong questions
          let mistakeEditorHtml = '';
          if (!d.is_correct) {
            const curReason = d.mistake_reason || '';
            const reasonBtns = MISTAKE_REASONS.map(function (r) {
              return '<button class="reason-pill' + (curReason === r ? ' active' : '') + '" data-reason-qid="' + esc(d.question_id) + '" data-reason-val="' + esc(r) + '">' + esc(r) + '</button>';
            }).join('');
            mistakeEditorHtml =
              '<div class="mistake-editor-box">' +
                '<div style="font-weight:700;font-size:13.5px;color:var(--gold);">🏷 错因归类与复盘笔记（已自动收录至错题本）</div>' +
                '<div class="reason-pills">' + reasonBtns + '</div>' +
                '<div style="display:flex;gap:8px;align-items:flex-end;">' +
                  '<textarea class="textarea" rows="2" data-note-input="' + esc(d.question_id) + '" placeholder="写下这道题下次不再踩坑的提醒（例如：看错年份/忘记截三位）...">' + esc(d.user_note || '') + '</textarea>' +
                  '<button class="btn btn-primary btn-sm" data-save-note="' + esc(d.question_id) + '">保存复盘</button>' +
                '</div>' +
              '</div>';
          }

          return (
            '<div class="review-card ' + (d.is_correct ? 'is-right' : 'is-wrong') + '" id="review-q-' + esc(d.question_id) + '">' +
              '<div class="question-meta-row">' +
                '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
                  '<span class="badge ' + (d.is_correct ? 'badge-jade' : 'badge-cinnabar') + '">' +
                    (d.is_correct ? '✓ 第 ' + qNum + ' 题 · 正确' : '✕ 第 ' + qNum + ' 题 · 错误') +
                  '</span>' +
                  '<span class="badge badge-neutral">' + esc(d.sub_topic || '') + '</span>' +
                  '<span class="badge ' + (isOvertime ? 'badge-cinnabar' : 'badge-jade') + '">用时 ' + esc(d.time_spent_sec) + 's / 目标 ' + esc(d.target_seconds || 60) + 's</span>' +
                '</div>' +
                '<div style="font-size:13.5px;font-weight:700;">' +
                  '你的选择：<span style="color:' + (d.is_correct ? 'var(--jade)' : 'var(--cinnabar)') + ';">' + esc(d.selected || '未作答') + '</span>' +
                  ' &nbsp;|&nbsp; 正确答案：<span style="color:var(--jade);">' + esc(d.answer) + '</span>' +
                '</div>' +
              '</div>' +
              (mat
                ? '<details style="margin-bottom:12px;background:#faf9f5;border:1px solid var(--border-color);border-radius:8px;padding:10px 14px;">' +
                    '<summary style="cursor:pointer;font-weight:600;color:var(--indigo);">📄 查看本题对应材料：' + esc(mat.title || '统计材料') + '</summary>' +
                    '<div style="margin-top:10px;">' + renderMaterialHtml(mat, true) + '</div>' +
                  '</details>'
                : '') +
              '<div class="question-stem">' + esc(d.stem || '') + '</div>' +
              (d.svg_question && global.SvgGraphics ? global.SvgGraphics.renderQuestion(d.svg_question, 88) : '') +
              optsHtml +
              renderMethodologyCardHtml(d) +
              mistakeEditorHtml +
            '</div>'
          );
        }).join('');

    state.container.innerHTML =
      '<div class="container-max">' +
        '<div class="card" style="margin-bottom:18px;">' +
          '<div class="report-hero">' +
            renderScoreRing(accPct) +
            '<div>' +
              '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:10px;">' +
                '<div>' +
                  '<span class="badge badge-indigo">' + esc(rep.module_name || state.activeModuleName) + ' · 刷题诊断报告</span>' +
                  '<h2 style="margin:6px 0 0;font-size:21px;">答对 ' + esc(rep.correct) + ' / ' + esc(rep.total) + ' 题（错题 ' + wrongCount + ' 道）</h2>' +
                '</div>' +
                '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                  '<button class="btn btn-outline" id="rep-to-mistakes">查看错题本</button>' +
                  '<button class="btn btn-outline" id="rep-to-setup">切换模块</button>' +
                  '<button class="btn btn-primary" id="rep-again-btn">再刷一组 →</button>' +
                '</div>' +
              '</div>' +
              '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;">' +
                '<div class="diag-item" style="margin:0;"><div class="stat-label">实际总用时</div><div style="font-size:18px;font-weight:700;">' + global.App.formatSeconds(rep.total_time || 0) + '</div></div>' +
                '<div class="diag-item" style="margin:0;"><div class="stat-label">目标参考用时</div><div style="font-size:18px;font-weight:700;">' + global.App.formatSeconds(rep.target_total_time || 0) + '</div></div>' +
                '<div class="diag-item" style="margin:0;"><div class="stat-label">平均每题用时</div><div style="font-size:18px;font-weight:700;">' + Number(rep.avg_time || 0).toFixed(1) + ' 秒</div></div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="report-diag-grid">' +
          '<div class="diag-card">' +
            '<h3 class="section-title">⏱ 时间效能诊断</h3>' +
            '<div style="font-size:13.5px;color:var(--ink-secondary);line-height:1.65;">' + esc(td.summary || '整体节奏平稳，请重点关注错题的方法论复盘。') + '</div>' +
            timeBadgesHtml +
          '</div>' +
          '<div class="diag-card">' +
            '<h3 class="section-title">🎯 薄弱考点诊断与建议</h3>' +
            weakHtml +
          '</div>' +
        '</div>' +

        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;flex-wrap:wrap;gap:10px;">' +
          '<h3 class="section-title" style="margin:0;">逐题错因复盘与方法论教学</h3>' +
          '<div class="pill-tabs">' +
            '<button class="pill-tab' + (state.reportFilter === 'wrong' ? ' active' : '') + '" data-rep-filter="wrong">只看错题 (' + wrongCount + ')</button>' +
            '<button class="pill-tab' + (state.reportFilter === 'all' ? ' active' : '') + '" data-rep-filter="all">全部题目 (' + details.length + ')</button>' +
          '</div>' +
        '</div>' +
        reviewCardsHtml +
      '</div>';

    document.getElementById('rep-to-mistakes').addEventListener('click', function () {
      global.App.navigate('mistakes');
    });
    document.getElementById('rep-to-setup').addEventListener('click', function () {
      renderSetup();
    });
    document.getElementById('rep-again-btn').addEventListener('click', function () {
      startQuiz({
        module: state.selectedModule,
        sub_topic: state.selectedSubTopic || undefined,
        difficulty: state.selectedDifficulty || undefined,
        count: state.selectedCount,
        mode: state.selectedMode
      });
    });

    state.container.querySelectorAll('[data-rep-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.reportFilter = btn.getAttribute('data-rep-filter');
        renderReport();
      });
    });

    state.container.querySelectorAll('[data-scroll-qid]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const qid = btn.getAttribute('data-scroll-qid');
        let el = document.getElementById('review-q-' + qid);
        if (!el && state.reportFilter !== 'all') {
          state.reportFilter = 'all';
          renderReport();
          el = document.getElementById('review-q-' + qid);
        }
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    // Save mistake reason immediately on pill click
    state.container.querySelectorAll('[data-reason-qid]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const qid = btn.getAttribute('data-reason-qid');
        const reason = btn.getAttribute('data-reason-val');
        try {
          await global.App.api('/api/mistakes/' + encodeURIComponent(qid), {
            method: 'PATCH',
            body: JSON.stringify({ mistake_reason: reason })
          });
          details.forEach(function (item) {
            if (item.question_id === qid) item.mistake_reason = reason;
          });
          renderReport();
          global.App.toast('已标记错因：' + reason, 'success');
        } catch (err) {
          global.App.toast('保存错因失败：' + err.message, 'error');
        }
      });
    });

    // Save reflection note
    state.container.querySelectorAll('[data-save-note]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const qid = btn.getAttribute('data-save-note');
        const textarea = state.container.querySelector('[data-note-input="' + qid + '"]');
        const note = textarea ? textarea.value.trim() : '';
        try {
          await global.App.api('/api/mistakes/' + encodeURIComponent(qid), {
            method: 'PATCH',
            body: JSON.stringify({ user_note: note })
          });
          details.forEach(function (item) {
            if (item.question_id === qid) item.user_note = note;
          });
          global.App.toast('复盘笔记已保存到错题本', 'success');
        } catch (err) {
          global.App.toast('保存笔记失败：' + err.message, 'error');
        }
      });
    });
  }

  global.QuizModule = {
    render: render,
    cleanup: cleanup,
    renderMaterialHtml: renderMaterialHtml,
    renderMethodologyCardHtml: renderMethodologyCardHtml,
    MISTAKE_REASONS: MISTAKE_REASONS
  };
})(window);
