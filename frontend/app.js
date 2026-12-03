/* ==========================================================================
   Main Application Router, Dashboard, Mistake Notebook & Methodology Handbook
   ========================================================================== */

(function (global) {
  'use strict';

  const VIEW_META = {
    overview: {
      title: '备考总览',
      subtitle: '行测基本功稳扎稳打，错题方法精准复盘，申论范文精读积累'
    },
    drills: {
      title: '基本功训练营',
      subtitle: '百化分、截位直除、增长量速算、图推特征图与言语信号词条件反射训练'
    },
    quiz: {
      title: '行测模块刷题',
      subtitle: '分模块专项练习与计时模考，交卷自动生成错因分析与方法论精讲'
    },
    mistakes: {
      title: '错题本与复盘',
      subtitle: '按模块与错因精准归档，支持个人反思笔记与一键重刷待攻克错题'
    },
    methodology: {
      title: '方法论宝典',
      subtitle: '六大行测模块解题 SOP、百化分速查表、图推特征图谱与言语行文速查'
    },
    shenlun: {
      title: '申论范文精读馆',
      subtitle: '一类文精读拆解、名师批注旁白、规范词遮罩背诵与个人金句本'
    }
  };

  const appState = {
    currentView: 'overview',
    mistakeFilters: {
      module: '',
      reason: '',
      mastered: '0' // '0' 待攻克 | '1' 已掌握 | 'all' 全部
    },
    mistakeExpanded: new Set(),
    methodologyTab: 'modules', // modules | fraction | graphic_cues | verbal_cues
    methodologyModId: 'data_analysis',
    fractionSearch: '',
    methodologyCache: null
  };

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatSeconds(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return String(m).padStart(2, '0') + ':' + String(rem).padStart(2, '0');
  }

  function formatDate(iso) {
    if (!iso) return '-';
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16).replace('T', ' ');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mi = String(d.getMinutes()).padStart(2, '0');
      return mm + '-' + dd + ' ' + hh + ':' + mi;
    } catch (e) {
      return String(iso);
    }
  }

  function toast(message, type) {
    const box = document.getElementById('toast-container');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    el.textContent = message;
    box.appendChild(el);
    setTimeout(function () {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 260);
    }, 2800);
  }

  async function api(url, options) {
    const opts = Object.assign({ headers: {} }, options || {});
    if (opts.body && !opts.headers['Content-Type']) {
      opts.headers['Content-Type'] = 'application/json';
    }
    const resp = await fetch(url, opts);
    let data = {};
    try {
      data = await resp.json();
    } catch (e) {
      data = {};
    }
    if (!resp.ok) {
      throw new Error(data.error || data.message || ('HTTP ' + resp.status));
    }
    return data;
  }

  async function refreshSidebarBadges() {
    try {
      const ov = await api('/api/overview');
      const badge = document.getElementById('sidebar-mistake-badge');
      if (badge) {
        const count = Number(ov.mistake_count || 0);
        if (count > 0) {
          badge.textContent = String(count);
          badge.classList.remove('hidden');
        } else {
          badge.classList.add('hidden');
        }
      }
    } catch (e) {
      // Ignore silent badge refresh errors
    }
  }

  function navigate(view, params) {
    if (!VIEW_META[view]) view = 'overview';

    // Cleanup timers/listeners from previous interactive views
    if (global.DrillsModule && global.DrillsModule.cleanup) global.DrillsModule.cleanup();
    if (global.QuizModule && global.QuizModule.cleanup) global.QuizModule.cleanup();

    appState.currentView = view;

    // Update sidebar active state & close mobile drawer
    document.querySelectorAll('.nav-item[data-view]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-view') === view);
    });
    const sidebar = document.getElementById('sidebar');
    if (sidebar) sidebar.classList.remove('mobile-open');

    // Update topbar
    const meta = VIEW_META[view];
    const titleEl = document.getElementById('topbar-title');
    const subEl = document.getElementById('topbar-subtitle');
    if (titleEl) titleEl.textContent = meta.title;
    if (subEl) subEl.textContent = meta.subtitle;

    const mainEl = document.getElementById('main-content');
    if (!mainEl) return;
    mainEl.scrollTop = 0;

    if (view === 'overview') {
      renderOverview(mainEl);
    } else if (view === 'drills') {
      global.DrillsModule.render(mainEl, params);
    } else if (view === 'quiz') {
      global.QuizModule.render(mainEl, params);
    } else if (view === 'mistakes') {
      renderMistakes(mainEl, params);
    } else if (view === 'methodology') {
      renderMethodology(mainEl, params);
    } else if (view === 'shenlun') {
      global.ShenlunModule.render(mainEl, params);
    }
  }

  /* ========================================================================
     VIEW 1: 备考总览 (Dashboard)
     ======================================================================== */
  async function renderOverview(container) {
    container.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>正在加载备考统计...</p></div>';
    let ov;
    try {
      ov = await api('/api/overview');
    } catch (err) {
      container.innerHTML =
        '<div class="empty-state"><div class="empty-state-icon">⚠</div><h3>无法连接本地学习服务</h3><p>' + escapeHtml(err.message) + '</p></div>';
      return;
    }

    // Update sidebar mistake badge
    const badge = document.getElementById('sidebar-mistake-badge');
    if (badge) {
      const cnt = Number(ov.mistake_count || 0);
      badge.textContent = String(cnt);
      badge.classList.toggle('hidden', cnt <= 0);
    }

    const hour = new Date().getHours();
    const greeting = hour < 12 ? '早安，备考人' : (hour < 18 ? '午后精进，稳步上岸' : '晚间复盘，沉淀高分');
    const accPct = Math.round(Number(ov.accuracy || 0));
    const modules = Array.isArray(ov.modules) ? ov.modules : [];
    const recentSessions = Array.isArray(ov.recent_sessions) ? ov.recent_sessions : [];

    const modCardsHtml = modules.map(function (m) {
      const mAcc = Math.round(Number(m.accuracy || 0));
      const answered = Number(m.answered || 0);
      const totalQ = Number(m.total_questions || 0);
      const fillCls = mAcc >= 80 ? 'jade' : (mAcc >= 60 ? 'gold' : (answered > 0 ? 'cinnabar' : ''));
      const barWidth = answered > 0 ? Math.max(6, mAcc) : 0;
      return (
        '<div class="module-prog-card">' +
          '<div class="module-prog-top">' +
            '<span class="module-prog-name">' + escapeHtml(m.name) + '</span>' +
            '<span class="badge ' + (answered > 0 ? (mAcc >= 80 ? 'badge-jade' : 'badge-indigo') : 'badge-neutral') + '">' +
              (answered > 0 ? ('正确率 ' + mAcc + '%') : '待开启') +
            '</span>' +
          '</div>' +
          '<div class="progress-track"><div class="progress-fill ' + fillCls + '" style="width:' + barWidth + '%;"></div></div>' +
          '<div class="module-prog-meta">' +
            '<span>题库 ' + totalQ + ' 题 · 已练 ' + answered + ' 次</span>' +
            '<span>' + (m.avg_seconds ? ('均时 ' + Number(m.avg_seconds).toFixed(0) + 's') : '尚未计时') + '</span>' +
          '</div>' +
          '<div style="display:flex;gap:8px;margin-top:4px;">' +
            '<button class="btn btn-soft btn-sm" style="flex:1;" data-ov-practice="' + escapeHtml(m.id) + '">立即练习</button>' +
            '<button class="btn btn-outline btn-sm" data-ov-method="' + escapeHtml(m.id) + '">方法</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    let sessionsHtml = '';
    if (recentSessions.length > 0) {
      sessionsHtml =
        '<div class="card">' +
          '<div class="card-header"><h3 class="card-title">最近刷题记录</h3></div>' +
          '<div style="overflow-x:auto;">' +
            '<table class="data-table">' +
              '<thead><tr><th>模块</th><th>模式</th><th>正确 / 总题数</th><th>正确率</th><th>总用时</th><th>时间</th></tr></thead>' +
              '<tbody>' +
                recentSessions.slice(0, 8).map(function (s) {
                  const sAcc = s.total ? Math.round((s.correct / s.total) * 100) : Math.round(Number(s.accuracy || 0));
                  const mLabel = s.mode === 'timed' ? '计时模考' : (s.mode === 'mistakes_only' ? '错题重刷' : '练习模式');
                  return (
                    '<tr>' +
                      '<td><strong>' + escapeHtml(s.module_name || s.module) + '</strong></td>' +
                      '<td><span class="badge badge-neutral">' + escapeHtml(mLabel) + '</span></td>' +
                      '<td>' + escapeHtml(s.correct) + ' / ' + escapeHtml(s.total) + '</td>' +
                      '<td><span class="badge ' + (sAcc >= 80 ? 'badge-jade' : (sAcc >= 60 ? 'badge-gold' : 'badge-cinnabar')) + '">' + sAcc + '%</span></td>' +
                      '<td>' + formatSeconds(s.total_time || s.duration_sec || 0) + '</td>' +
                      '<td style="color:var(--ink-muted);">' + escapeHtml(formatDate(s.created_at)) + '</td>' +
                    '</tr>'
                  );
                }).join('') +
              '</tbody>' +
            '</table>' +
          '</div>' +
        '</div>';
    } else {
      sessionsHtml =
        '<div class="empty-state">' +
          '<div class="empty-state-icon">📝</div>' +
          '<h3>还没有刷题记录</h3>' +
          '<p>推荐先从“资料分析”或“图形推理”练一组 5 题，体验交卷后的错因诊断与方法论教学！</p>' +
          '<button class="btn btn-primary" id="ov-first-quiz" style="margin-top:8px;">立即开始第一组刷题 →</button>' +
        '</div>';
    }

    container.innerHTML =
      '<div class="container-max">' +
        '<div class="hero-banner">' +
          '<div>' +
            '<div class="hero-greeting">' + greeting + ' · 连续打卡 ' + escapeHtml(ov.streak_days || 0) + ' 天</div>' +
            '<p class="hero-sub">行测重“特征识别 + 基本功提速”，申论重“立意框架 + 规范表达”。今天也请保持节奏！</p>' +
          '</div>' +
          '<div class="hero-actions">' +
            '<button class="btn btn-hero-gold" id="hero-drill-btn">⚡ 百化分 / 图推速训</button>' +
            '<button class="btn btn-hero-glass" id="hero-shenlun-btn">📜 精读申论一类文</button>' +
          '</div>' +
        '</div>' +

        '<div class="stats-grid">' +
          '<div class="stat-card"><span class="stat-label">累计刷题</span><span class="stat-value indigo">' + escapeHtml(ov.total_answered || 0) + '</span><span class="stat-foot">答对 ' + escapeHtml(ov.total_correct || 0) + ' 题</span></div>' +
          '<div class="stat-card"><span class="stat-label">总体正确率</span><span class="stat-value ' + (accPct >= 75 ? 'jade' : 'indigo') + '">' + accPct + '%</span><span class="stat-foot">目标稳定 80%+</span></div>' +
          '<div class="stat-card"><span class="stat-label">今日题量</span><span class="stat-value jade">' + escapeHtml(ov.today_answered || 0) + '</span><span class="stat-foot">贵在每日手感不断</span></div>' +
          '<div class="stat-card"><span class="stat-label">待攻克错题</span><span class="stat-value cinnabar">' + escapeHtml(ov.mistake_count || 0) + '</span><span class="stat-foot">已攻克 ' + escapeHtml(ov.mastered_mistakes || 0) + ' 题</span></div>' +
          '<div class="stat-card"><span class="stat-label">收藏申论金句</span><span class="stat-value gold">' + escapeHtml(ov.bookmark_count || 0) + '</span><span class="stat-foot">高分表达随时背诵</span></div>' +
        '</div>' +

        '<div class="dashboard-split">' +
          '<div class="card">' +
            '<div class="card-header">' +
              '<h3 class="card-title">行测六大模块掌握度</h3>' +
              '<button class="btn btn-ghost btn-sm" id="ov-all-quiz">进入全部模块 →</button>' +
            '</div>' +
            '<div class="module-progress-list">' + modCardsHtml + '</div>' +
          '</div>' +
          '<div class="card">' +
            '<div class="card-header"><h3 class="card-title">高频提分快捷入口</h3></div>' +
            '<div class="quick-entry-stack">' +
              '<div class="quick-entry-card indigo-accent" id="qe-drills">' +
                '<div>' +
                  '<div class="quick-entry-title">⚡ 基本功训练营（每日 5 分钟）</div>' +
                  '<div class="quick-entry-desc">百化分条件反射 · 截位直除 · 图推特征图 3 秒速判</div>' +
                '</div>' +
                '<span class="badge badge-indigo">进入</span>' +
              '</div>' +
              '<div class="quick-entry-card gold-accent" id="qe-shenlun">' +
                '<div>' +
                  '<div class="quick-entry-title">📜 申论范文精读馆</div>' +
                  '<div class="quick-entry-desc">10 篇高分示范 · 名师批注旁白 · 规范词遮罩背诵</div>' +
                '</div>' +
                '<span class="badge badge-gold">精读</span>' +
              '</div>' +
              '<div class="quick-entry-card jade-accent" id="qe-mistakes">' +
                '<div>' +
                  '<div class="quick-entry-title">📕 错题专项清零</div>' +
                  '<div class="quick-entry-desc">当前待攻克 ' + escapeHtml(ov.mistake_count || 0) + ' 道错题，按错因分类复盘重刷</div>' +
                '</div>' +
                '<span class="badge badge-jade">复盘</span>' +
              '</div>' +
              '<div class="quick-entry-card" id="qe-methodology">' +
                '<div>' +
                  '<div class="quick-entry-title">🧭 方法论与百化分速查宝典</div>' +
                  '<div class="quick-entry-desc">资料公式、图推特征图谱、言语关联词一站查阅</div>' +
                '</div>' +
                '<span class="badge badge-neutral">查阅</span>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        sessionsHtml +
      '</div>';

    document.getElementById('hero-drill-btn').addEventListener('click', function () { navigate('drills'); });
    document.getElementById('hero-shenlun-btn').addEventListener('click', function () { navigate('shenlun'); });
    document.getElementById('ov-all-quiz').addEventListener('click', function () { navigate('quiz'); });
    document.getElementById('qe-drills').addEventListener('click', function () { navigate('drills'); });
    document.getElementById('qe-shenlun').addEventListener('click', function () { navigate('shenlun'); });
    document.getElementById('qe-mistakes').addEventListener('click', function () { navigate('mistakes'); });
    document.getElementById('qe-methodology').addEventListener('click', function () { navigate('methodology'); });

    const firstQuizBtn = document.getElementById('ov-first-quiz');
    if (firstQuizBtn) {
      firstQuizBtn.addEventListener('click', function () {
        navigate('quiz', { module: 'data_analysis' });
      });
    }

    container.querySelectorAll('[data-ov-practice]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        navigate('quiz', { module: btn.getAttribute('data-ov-practice') });
      });
    });

    container.querySelectorAll('[data-ov-method]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        appState.methodologyTab = 'modules';
        appState.methodologyModId = btn.getAttribute('data-ov-method');
        navigate('methodology');
      });
    });
  }

  /* ========================================================================
     VIEW 4: 错题本与复盘 (Mistake Notebook)
     ======================================================================== */
  async function renderMistakes(container) {
    container.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>正在加载错题本...</p></div>';
    const f = appState.mistakeFilters;
    const qs = new URLSearchParams();
    if (f.module) qs.set('module', f.module);
    if (f.reason) qs.set('reason', f.reason);
    if (f.mastered) qs.set('mastered', f.mastered);

    let data;
    try {
      data = await api('/api/mistakes?' + qs.toString());
    } catch (err) {
      container.innerHTML = '<div class="empty-state"><h3>加载错题本失败</h3><p>' + escapeHtml(err.message) + '</p></div>';
      return;
    }

    const mistakes = Array.isArray(data.mistakes) ? data.mistakes : [];
    const materials = data.materials || {};
    const reasons = global.QuizModule ? global.QuizModule.MISTAKE_REASONS : ['审题陷阱', '公式混淆', '计算失误', '规律漏看', '概念不清', '耗时过长'];

    const modOpts = [
      { id: '', name: '全部行测模块' },
      { id: 'data_analysis', name: '资料分析' },
      { id: 'graphic_reasoning', name: '图形推理' },
      { id: 'logic_judgment', name: '逻辑与判断' },
      { id: 'verbal', name: '言语理解与表达' },
      { id: 'quant', name: '数量关系' },
      { id: 'common_sense', name: '政治理论与常识' }
    ].map(function (m) {
      return '<option value="' + escapeHtml(m.id) + '"' + (f.module === m.id ? ' selected' : '') + '>' + escapeHtml(m.name) + '</option>';
    }).join('');

    const reasonOpts = ['<option value="">全部错因标签</option>'].concat(
      reasons.map(function (r) {
        return '<option value="' + escapeHtml(r) + '"' + (f.reason === r ? ' selected' : '') + '>' + escapeHtml(r) + '</option>';
      })
    ).join('');

    const listHtml = mistakes.length === 0
      ? '<div class="empty-state">' +
          '<div class="empty-state-icon">🎉</div>' +
          '<h3>当前筛选下暂无错题</h3>' +
          '<p>做错的题目会自动收录到这里，并附带完整的方法论精讲与错因归档。</p>' +
        '</div>'
      : mistakes.map(function (m) {
          const qid = m.question_id || m.id;
          const isOpen = appState.mistakeExpanded.has(qid);
          const isMastered = Boolean(m.mastered);
          const mat = m.material_id ? materials[m.material_id] : null;
          const hasSvgOpts = Array.isArray(m.options) && m.options.some(function (o) { return o && o.svg; });

          let bodyHtml = '';
          if (isOpen) {
            const optsHtml = hasSvgOpts
              ? '<div class="options-svg-grid">' +
                  m.options.map(function (opt) {
                    let cls = 'option-item option-svg-card';
                    if (opt.key === m.answer) cls += ' correct';
                    else if (opt.key === m.last_selected && m.last_selected !== m.answer) cls += ' wrong';
                    return (
                      '<div class="' + cls + '" style="cursor:default;">' +
                        '<span class="option-key-badge">' + escapeHtml(opt.key) + '</span>' +
                        (opt.svg && global.SvgGraphics ? global.SvgGraphics.renderCell(opt.svg, 94) : '') +
                      '</div>'
                    );
                  }).join('') +
                '</div>'
              : '<div class="options-list">' +
                  (m.options || []).map(function (opt) {
                    let cls = 'option-item';
                    if (opt.key === m.answer) cls += ' correct';
                    else if (opt.key === m.last_selected && m.last_selected !== m.answer) cls += ' wrong';
                    return (
                      '<div class="' + cls + '" style="cursor:default;">' +
                        '<span class="option-key-badge">' + escapeHtml(opt.key) + '</span>' +
                        '<span class="option-text">' + escapeHtml(opt.text || '') + '</span>' +
                      '</div>'
                    );
                  }).join('') +
                '</div>';

            const reasonPills = reasons.map(function (r) {
              return '<button class="reason-pill' + (m.mistake_reason === r ? ' active' : '') + '" data-mk-reason="' + escapeHtml(qid) + '" data-mk-rval="' + escapeHtml(r) + '">' + escapeHtml(r) + '</button>';
            }).join('');

            bodyHtml =
              '<div class="mistake-card-body">' +
                (mat
                  ? '<details style="margin-bottom:12px;background:#faf9f5;border:1px solid var(--border-color);border-radius:8px;padding:10px 14px;">' +
                      '<summary style="cursor:pointer;font-weight:600;color:var(--indigo);">📄 查看对应材料：' + escapeHtml(mat.title || '统计材料') + '</summary>' +
                      '<div style="margin-top:10px;">' + global.QuizModule.renderMaterialHtml(mat, true) + '</div>' +
                    '</details>'
                  : '') +
                '<div class="question-stem">' + escapeHtml(m.stem || '') + '</div>' +
                (m.svg_question && global.SvgGraphics ? global.SvgGraphics.renderQuestion(m.svg_question, 88) : '') +
                optsHtml +
                global.QuizModule.renderMethodologyCardHtml(m) +
                '<div class="mistake-editor-box">' +
                  '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">' +
                    '<strong style="font-size:13.5px;color:var(--gold);">🏷 错因归类与复盘笔记</strong>' +
                    '<button class="btn ' + (isMastered ? 'btn-outline' : 'btn-jade') + ' btn-sm" data-mk-master="' + escapeHtml(qid) + '" data-mk-mval="' + (isMastered ? '0' : '1') + '">' +
                      (isMastered ? '↺ 移回待攻克' : '✓ 标记已掌握') +
                    '</button>' +
                  '</div>' +
                  '<div class="reason-pills">' + reasonPills + '</div>' +
                  '<div style="display:flex;gap:8px;align-items:flex-end;">' +
                    '<textarea class="textarea" rows="2" data-mk-note-input="' + escapeHtml(qid) + '" placeholder="记录个人易错点、速算反思...">' + escapeHtml(m.user_note || '') + '</textarea>' +
                    '<button class="btn btn-primary btn-sm" data-mk-save-note="' + escapeHtml(qid) + '">保存笔记</button>' +
                  '</div>' +
                '</div>' +
              '</div>';
          }

          return (
            '<div class="mistake-card">' +
              '<div class="mistake-card-summary" data-mk-toggle="' + escapeHtml(qid) + '">' +
                '<div style="min-width:0;flex:1;">' +
                  '<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:5px;">' +
                    '<span class="badge badge-indigo">' + escapeHtml(m.module_name || m.module) + '</span>' +
                    '<span class="badge badge-neutral">' + escapeHtml(m.sub_topic || '') + '</span>' +
                    '<span class="badge badge-cinnabar">错 ' + escapeHtml(m.wrong_count || 1) + ' 次</span>' +
                    (m.mistake_reason ? '<span class="badge badge-gold">' + escapeHtml(m.mistake_reason) + '</span>' : '') +
                    (isMastered ? '<span class="badge badge-jade">已掌握</span>' : '') +
                  '</div>' +
                  '<div style="font-weight:600;color:var(--ink-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' +
                    escapeHtml((m.stem || '').replace(/\s+/g, ' ')) +
                  '</div>' +
                '</div>' +
                '<div style="display:flex;align-items:center;gap:10px;flex-shrink:0;">' +
                  '<span style="font-size:12.5px;color:var(--ink-muted);">上次选 ' + escapeHtml(m.last_selected || '-') + ' / 正解 ' + escapeHtml(m.answer) + '</span>' +
                  '<span style="color:var(--indigo);font-weight:700;">' + (isOpen ? '▲ 收起' : '▼ 展开精讲') + '</span>' +
                '</div>' +
              '</div>' +
              bodyHtml +
            '</div>'
          );
        }).join('');

    container.innerHTML =
      '<div class="container-max">' +
        '<div class="filter-toolbar">' +
          '<select id="mk-mod-filter" class="select">' + modOpts + '</select>' +
          '<select id="mk-reason-filter" class="select">' + reasonOpts + '</select>' +
          '<div class="pill-tabs">' +
            '<button class="pill-tab' + (f.mastered === '0' ? ' active' : '') + '" data-mk-status="0">待攻克</button>' +
            '<button class="pill-tab' + (f.mastered === '1' ? ' active' : '') + '" data-mk-status="1">已掌握</button>' +
            '<button class="pill-tab' + (f.mastered === 'all' ? ' active' : '') + '" data-mk-status="all">全部错题</button>' +
          '</div>' +
          '<div style="margin-left:auto;">' +
            '<button id="mk-retry-btn" class="btn btn-primary"' + (mistakes.length === 0 ? ' disabled' : '') + '>🔁 按当前筛选重刷错题 (' + mistakes.length + ')</button>' +
          '</div>' +
        '</div>' +
        listHtml +
      '</div>';

    document.getElementById('mk-mod-filter').addEventListener('change', function (e) {
      appState.mistakeFilters.module = e.target.value;
      renderMistakes(container);
    });
    document.getElementById('mk-reason-filter').addEventListener('change', function (e) {
      appState.mistakeFilters.reason = e.target.value;
      renderMistakes(container);
    });
    container.querySelectorAll('[data-mk-status]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        appState.mistakeFilters.mastered = btn.getAttribute('data-mk-status');
        renderMistakes(container);
      });
    });

    document.getElementById('mk-retry-btn').addEventListener('click', function () {
      const qids = mistakes.map(function (m) { return m.question_id || m.id; }).filter(Boolean);
      if (qids.length === 0) return;
      navigate('quiz', {
        module: f.module || (mistakes[0] && mistakes[0].module) || 'all',
        mode: 'mistakes_only',
        count: qids.length,
        question_ids: qids,
        autoStart: true
      });
    });

    container.querySelectorAll('[data-mk-toggle]').forEach(function (el) {
      el.addEventListener('click', function () {
        const qid = el.getAttribute('data-mk-toggle');
        if (appState.mistakeExpanded.has(qid)) appState.mistakeExpanded.delete(qid);
        else appState.mistakeExpanded.add(qid);
        renderMistakes(container);
      });
    });

    container.querySelectorAll('[data-mk-reason]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const qid = btn.getAttribute('data-mk-reason');
        const reason = btn.getAttribute('data-mk-rval');
        try {
          await api('/api/mistakes/' + encodeURIComponent(qid), {
            method: 'PATCH',
            body: JSON.stringify({ mistake_reason: reason })
          });
          toast('错因已更新为：' + reason, 'success');
          renderMistakes(container);
        } catch (err) {
          toast('更新失败：' + err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-mk-save-note]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const qid = btn.getAttribute('data-mk-save-note');
        const ta = container.querySelector('[data-mk-note-input="' + qid + '"]');
        const note = ta ? ta.value.trim() : '';
        try {
          await api('/api/mistakes/' + encodeURIComponent(qid), {
            method: 'PATCH',
            body: JSON.stringify({ user_note: note })
          });
          toast('个人复盘笔记已保存', 'success');
        } catch (err) {
          toast('保存失败：' + err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-mk-master]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const qid = btn.getAttribute('data-mk-master');
        const mval = btn.getAttribute('data-mk-mval') === '1';
        try {
          await api('/api/mistakes/' + encodeURIComponent(qid), {
            method: 'PATCH',
            body: JSON.stringify({ mastered: mval })
          });
          toast(mval ? '恭喜攻克该错题！' : '已移回待攻克列表', 'success');
          refreshSidebarBadges();
          renderMistakes(container);
        } catch (err) {
          toast('更新失败：' + err.message, 'error');
        }
      });
    });
  }

  /* ========================================================================
     VIEW 5: 方法论宝典 (Methodology Handbook)
     ======================================================================== */
  async function renderMethodology(container) {
    if (!appState.methodologyCache) {
      container.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>正在加载方法论宝典...</p></div>';
      try {
        appState.methodologyCache = await api('/api/methodology');
      } catch (err) {
        container.innerHTML = '<div class="empty-state"><h3>加载方法论失败</h3><p>' + escapeHtml(err.message) + '</p></div>';
        return;
      }
    }

    const data = appState.methodologyCache || {};
    const modules = Array.isArray(data.modules) ? data.modules : [];
    const fracTable = Array.isArray(data.fraction_table) ? data.fraction_table : [];
    const graphicCues = Array.isArray(data.graphic_cues) ? data.graphic_cues : [];
    const verbalCues = Array.isArray(data.verbal_cues) ? data.verbal_cues : [];

    const tabsHtml =
      '<div class="subtabs-bar">' +
        '<button class="subtab-btn' + (appState.methodologyTab === 'modules' ? ' active' : '') + '" data-mh-tab="modules">📘 六大模块 SOP 与公式</button>' +
        '<button class="subtab-btn' + (appState.methodologyTab === 'fraction' ? ' active' : '') + '" data-mh-tab="fraction">⅓ 百化分速查表 (' + fracTable.length + ')</button>' +
        '<button class="subtab-btn' + (appState.methodologyTab === 'graphic_cues' ? ' active' : '') + '" data-mh-tab="graphic_cues">❖ 图推特征图图谱 (' + graphicCues.length + ')</button>' +
        '<button class="subtab-btn' + (appState.methodologyTab === 'verbal_cues' ? ' active' : '') + '" data-mh-tab="verbal_cues">📖 言语关联词速查 (' + verbalCues.length + ')</button>' +
      '</div>';

    let bodyHtml = '';

    if (appState.methodologyTab === 'modules') {
      const curMod = modules.find(function (m) { return m.id === appState.methodologyModId; }) || modules[0];
      if (curMod) appState.methodologyModId = curMod.id;

      const modPills = modules.map(function (m) {
        return '<button class="pill-tab' + (curMod && m.id === curMod.id ? ' active' : '') + '" data-mh-mod="' + escapeHtml(m.id) + '">' + escapeHtml(m.name) + '</button>';
      }).join('');

      if (curMod) {
        const principles = Array.isArray(curMod.core_principles) ? curMod.core_principles : [];
        const sections = Array.isArray(curMod.sections) ? curMod.sections : [];
        bodyHtml =
          '<div class="pill-tabs" style="margin-bottom:16px;">' + modPills + '</div>' +
          '<div class="card" style="margin-bottom:16px;border-left:4px solid var(--indigo);">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:8px;">' +
              '<div>' +
                '<h2 style="margin:0;font-size:19px;">' + escapeHtml(curMod.name) + ' · 核心方法论</h2>' +
                '<div style="font-size:13.5px;color:var(--indigo);font-weight:600;margin-top:3px;">' + escapeHtml(curMod.tagline || '') + '</div>' +
              '</div>' +
              '<button class="btn btn-primary btn-sm" id="mh-go-practice">去刷本模块真题 →</button>' +
            '</div>' +
            '<ul style="margin:8px 0 0;padding-left:20px;font-size:13.5px;color:var(--ink-secondary);">' +
              principles.map(function (p) { return '<li style="margin-bottom:4px;">' + escapeHtml(p) + '</li>'; }).join('') +
            '</ul>' +
          '</div>' +
          '<div class="handbook-grid">' +
            sections.map(function (sec) {
              const items = Array.isArray(sec.items) ? sec.items : [];
              return (
                '<div class="formula-card">' +
                  '<h3 class="section-title">' + escapeHtml(sec.title) + '</h3>' +
                  (sec.summary ? '<p style="font-size:13px;color:var(--ink-secondary);margin-bottom:10px;">' + escapeHtml(sec.summary) + '</p>' : '') +
                  items.map(function (it) {
                    return (
                      '<div class="diag-item">' +
                        '<div style="font-weight:700;color:var(--ink-primary);">' + escapeHtml(it.name) + '</div>' +
                        (it.formula ? '<div class="formula-pill">' + escapeHtml(it.formula) + '</div>' : '') +
                        (it.tip ? '<div style="font-size:12.5px;color:var(--ink-secondary);margin-top:3px;">💡 ' + escapeHtml(it.tip) + '</div>' : '') +
                      '</div>'
                    );
                  }).join('') +
                '</div>'
              );
            }).join('') +
          '</div>';
      } else {
        bodyHtml = '<div class="empty-state"><h3>暂无模块方法论数据</h3></div>';
      }
    } else if (appState.methodologyTab === 'fraction') {
      const q = appState.fractionSearch.trim().toLowerCase();
      const filtered = fracTable.filter(function (row) {
        if (!q) return true;
        return [row.pct, row.frac, String(row.n), row.tip].join(' ').toLowerCase().indexOf(q) !== -1;
      });

      bodyHtml =
        '<div class="filter-toolbar">' +
          '<input id="mh-frac-search" class="input" type="search" placeholder="输入百分数或分数速查，如 14.3 或 1/7..." value="' + escapeHtml(appState.fractionSearch) + '" style="min-width:260px;flex:1;" />' +
          '<button class="btn btn-primary" id="mh-drill-fraction">⚡ 立即进入百化分速训 →</button>' +
        '</div>' +
        '<div class="card">' +
          '<div style="overflow-x:auto;">' +
            '<table class="data-table">' +
              '<thead><tr><th>高频百分数</th><th>对应分数</th><th>n 值（用于 A/(n±1)）</th><th>记忆口诀 / 速算提示</th></tr></thead>' +
              '<tbody>' +
                filtered.map(function (r) {
                  return (
                    '<tr>' +
                      '<td><strong style="color:var(--indigo);font-size:15px;">' + escapeHtml(r.pct) + '</strong></td>' +
                      '<td><span class="formula-pill" style="margin:0;">' + escapeHtml(r.frac) + '</span></td>' +
                      '<td style="font-family:var(--font-mono);font-weight:700;">' + escapeHtml(r.n) + '</td>' +
                      '<td style="color:var(--ink-secondary);">' + escapeHtml(r.tip || '') + '</td>' +
                    '</tr>'
                  );
                }).join('') +
              '</tbody>' +
            '</table>' +
          '</div>' +
        '</div>';
    } else if (appState.methodologyTab === 'graphic_cues') {
      bodyHtml =
        '<div class="filter-toolbar">' +
          '<strong style="flex:1;">图推提速秘诀：先看“特征图”，再验证规律，切忌盲目逐项硬试！</strong>' +
          '<button class="btn btn-primary" id="mh-drill-gcue">⚡ 3 秒特征图速判训练 →</button>' +
        '</div>' +
        '<div class="cue-gallery-grid">' +
          graphicCues.map(function (c) {
            return (
              '<div class="cue-card">' +
                '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
                  '<strong style="font-size:15px;">' + escapeHtml(c.feature) + '</strong>' +
                  '<span class="badge badge-indigo">' + escapeHtml(c.correct_category) + '</span>' +
                '</div>' +
                (c.example_svg && global.SvgGraphics
                  ? '<div style="display:flex;justify-content:center;padding:6px 0;">' + global.SvgGraphics.renderCell(c.example_svg, 112) + '</div>'
                  : '') +
                '<div style="font-size:13px;color:var(--ink-secondary);background:#faf9f5;padding:9px 11px;border-radius:6px;flex:1;">' +
                  '<strong>思维路径：</strong>' + escapeHtml(c.thinking_path) +
                '</div>' +
              '</div>'
            );
          }).join('') +
        '</div>';
    } else if (appState.methodologyTab === 'verbal_cues') {
      bodyHtml =
        '<div class="filter-toolbar">' +
          '<strong style="flex:1;">言语理解提速秘诀：抓关联词定重点，辨行文脉络排干扰！</strong>' +
          '<button class="btn btn-primary" id="mh-drill-vcue">⚡ 言语关联词速判训练 →</button>' +
        '</div>' +
        '<div class="handbook-grid">' +
          verbalCues.map(function (v) {
            return (
              '<div class="card card-compact">' +
                '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">' +
                  '<strong style="font-size:15.5px;color:var(--indigo);">' + escapeHtml(v.signal) + '</strong>' +
                  '<span class="badge badge-gold">' + escapeHtml(v.relation) + '</span>' +
                '</div>' +
                '<div style="font-size:13.5px;margin-bottom:6px;"><strong>考场规则：</strong>' + escapeHtml(v.rule) + '</div>' +
                '<div style="font-size:13px;color:var(--jade);margin-bottom:6px;"><strong>第一反应：</strong>' + escapeHtml(v.correct_action) + '</div>' +
                (v.example ? '<div style="font-size:12.5px;color:var(--ink-secondary);background:#faf9f5;padding:8px 10px;border-radius:6px;">例：' + escapeHtml(v.example) + '</div>' : '') +
              '</div>'
            );
          }).join('') +
        '</div>';
    }

    container.innerHTML = '<div class="container-max">' + tabsHtml + bodyHtml + '</div>';

    container.querySelectorAll('[data-mh-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        appState.methodologyTab = btn.getAttribute('data-mh-tab');
        renderMethodology(container);
      });
    });

    container.querySelectorAll('[data-mh-mod]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        appState.methodologyModId = btn.getAttribute('data-mh-mod');
        renderMethodology(container);
      });
    });

    const goPractice = document.getElementById('mh-go-practice');
    if (goPractice) {
      goPractice.addEventListener('click', function () {
        navigate('quiz', { module: appState.methodologyModId });
      });
    }

    const fracSearch = document.getElementById('mh-frac-search');
    if (fracSearch) {
      fracSearch.addEventListener('input', function (e) {
        appState.fractionSearch = e.target.value;
        renderMethodology(container);
        const el = document.getElementById('mh-frac-search');
        if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
      });
    }

    const drillFrac = document.getElementById('mh-drill-fraction');
    if (drillFrac) drillFrac.addEventListener('click', function () { navigate('drills', { autoStartType: 'fraction', count: 10 }); });

    const drillG = document.getElementById('mh-drill-gcue');
    if (drillG) drillG.addEventListener('click', function () { navigate('drills', { autoStartType: 'graphic_cue', count: 10 }); });

    const drillV = document.getElementById('mh-drill-vcue');
    if (drillV) drillV.addEventListener('click', function () { navigate('drills', { autoStartType: 'verbal_cue', count: 10 }); });
  }

  /* ========================================================================
     Bootstrap
     ======================================================================== */
  function init() {
    document.querySelectorAll('.nav-item[data-view]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        navigate(btn.getAttribute('data-view'));
      });
    });

    const sidebar = document.getElementById('sidebar');
    const collapseBtn = document.getElementById('sidebar-collapse-btn');
    const brandSeal = document.querySelector('.brand-seal');
    if (collapseBtn && sidebar) {
      collapseBtn.addEventListener('click', function () {
        sidebar.classList.toggle('collapsed');
      });
    }
    if (brandSeal && sidebar) {
      brandSeal.addEventListener('click', function () {
        if (sidebar.classList.contains('collapsed')) {
          sidebar.classList.remove('collapsed');
        }
      });
    }

    const mobileBtn = document.getElementById('mobile-menu-btn');
    if (mobileBtn && sidebar) {
      mobileBtn.addEventListener('click', function () {
        sidebar.classList.toggle('mobile-open');
      });
    }

    const quickDrillBtn = document.getElementById('quick-drill-btn');
    if (quickDrillBtn) {
      quickDrillBtn.addEventListener('click', function () {
        navigate('drills', { autoStartType: 'fraction', count: 10 });
      });
    }

    const quickQuizBtn = document.getElementById('quick-quiz-btn');
    if (quickQuizBtn) {
      quickQuizBtn.addEventListener('click', function () {
        navigate('quiz');
      });
    }

    navigate('overview');
  }

  global.App = {
    api: api,
    escapeHtml: escapeHtml,
    formatSeconds: formatSeconds,
    formatDate: formatDate,
    toast: toast,
    navigate: navigate,
    refreshSidebarBadges: refreshSidebarBadges
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
