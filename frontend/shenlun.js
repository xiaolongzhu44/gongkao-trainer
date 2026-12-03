/* ==========================================================================
   Shenlun Model Essays, Standard Terms & Golden Sentences (shenlun.js)
   ========================================================================== */

(function (global) {
  'use strict';

  const state = {
    container: null,
    subTab: 'essays', // essays | terms | methods | bookmarks
    essays: [],
    standardTerms: [],
    writingMethods: [],
    categories: [],
    themes: [],
    bookmarks: [],
    bookmarkedSet: new Set(),

    // Filters
    filterCategory: '',
    filterTheme: '',
    filterQuery: '',
    termCategory: '',
    termQuery: '',
    bookmarkQuery: '',

    // Reading view state
    activeEssayId: null,
    showRoles: true,
    showHighlights: true,
    showComments: true,

    // Recitation mask mode for standard terms
    maskMode: false,
    revealedTerms: new Set()
  };

  function esc(str) {
    return global.App ? global.App.escapeHtml(str) : String(str || '');
  }

  function escapeRegex(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function highlightPhrases(text, phrases) {
    const safeText = esc(text || '');
    if (!state.showHighlights || !Array.isArray(phrases) || phrases.length === 0) {
      return safeText;
    }
    const cleaned = phrases
      .map(function (p) { return String(p || '').trim(); })
      .filter(Boolean)
      .sort(function (a, b) { return b.length - a.length; });
    if (cleaned.length === 0) return safeText;

    const pattern = cleaned.map(function (p) { return escapeRegex(esc(p)); }).join('|');
    try {
      const re = new RegExp('(' + pattern + ')', 'g');
      return safeText.replace(re, '<mark class="phrase-hl">$1</mark>');
    } catch (e) {
      return safeText;
    }
  }

  function roleBadgeClass(roleType) {
    switch (roleType) {
      case 'intro': return 'badge-indigo';
      case 'body': return 'badge-jade';
      case 'transition': return 'badge-gold';
      case 'conclusion': return 'badge-cinnabar';
      default: return 'badge-neutral';
    }
  }

  async function loadData() {
    const [essayData, bmData] = await Promise.all([
      global.App.api('/api/shenlun/essays'),
      global.App.api('/api/bookmarks')
    ]);
    state.essays = Array.isArray(essayData.essays) ? essayData.essays : [];
    state.standardTerms = Array.isArray(essayData.standard_terms) ? essayData.standard_terms : [];
    state.writingMethods = Array.isArray(essayData.writing_methods) ? essayData.writing_methods : [];
    state.categories = Array.isArray(essayData.categories) ? essayData.categories : [];
    state.themes = Array.isArray(essayData.themes) ? essayData.themes : [];
    state.bookmarks = Array.isArray(bmData.bookmarks) ? bmData.bookmarks : [];

    state.bookmarkedSet = new Set();
    if (Array.isArray(essayData.bookmarked_texts)) {
      essayData.bookmarked_texts.forEach(function (t) { state.bookmarkedSet.add(t); });
    }
    state.bookmarks.forEach(function (b) {
      if (b && b.content) state.bookmarkedSet.add(b.content);
    });
  }

  async function render(container, params) {
    state.container = container;
    if (params && params.subTab) {
      state.subTab = params.subTab;
      state.activeEssayId = null;
    }
    if (params && params.essayId) {
      state.subTab = 'essays';
      state.activeEssayId = params.essayId;
    }

    container.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>正在加载申论范文与规范词库...</p></div>';
    try {
      await loadData();
    } catch (e) {
      global.App.toast('加载申论资料失败：' + e.message, 'error');
    }
    renderView();
  }

  function renderView() {
    if (!state.container) return;

    if (state.subTab === 'essays' && state.activeEssayId) {
      const essay = state.essays.find(function (e) { return e.id === state.activeEssayId; });
      if (essay) {
        renderEssayReader(essay);
        return;
      }
      state.activeEssayId = null;
    }

    const tabsHtml =
      '<div class="subtabs-bar">' +
        '<button class="subtab-btn' + (state.subTab === 'essays' ? ' active' : '') + '" data-sl-tab="essays">📜 优秀范文精读 (' + state.essays.length + ')</button>' +
        '<button class="subtab-btn' + (state.subTab === 'terms' ? ' active' : '') + '" data-sl-tab="terms">🏛 规范词对照库 (' + state.standardTerms.length + ')</button>' +
        '<button class="subtab-btn' + (state.subTab === 'methods' ? ' active' : '') + '" data-sl-tab="methods">🧭 写作方法论 (' + state.writingMethods.length + ')</button>' +
        '<button class="subtab-btn' + (state.subTab === 'bookmarks' ? ' active' : '') + '" data-sl-tab="bookmarks">★ 我的金句本 (' + state.bookmarks.length + ')</button>' +
      '</div>';

    let contentHtml = '';
    if (state.subTab === 'essays') contentHtml = buildEssaysListHtml();
    else if (state.subTab === 'terms') contentHtml = buildTermsHtml();
    else if (state.subTab === 'methods') contentHtml = buildMethodsHtml();
    else contentHtml = buildBookmarksHtml();

    state.container.innerHTML = '<div class="container-max">' + tabsHtml + contentHtml + '</div>';

    state.container.querySelectorAll('[data-sl-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.subTab = btn.getAttribute('data-sl-tab');
        state.activeEssayId = null;
        renderView();
      });
    });

    bindCurrentTabEvents();
  }

  function buildEssaysListHtml() {
    const q = state.filterQuery.trim().toLowerCase();
    const filtered = state.essays.filter(function (e) {
      if (state.filterCategory && e.category !== state.filterCategory) return false;
      if (state.filterTheme && e.theme !== state.filterTheme) return false;
      if (q) {
        const hay = [e.title, e.subtitle, e.theme, e.category, e.prompt, (e.analysis && e.analysis.core_thesis)].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    const catPills = [''].concat(state.categories).map(function (c) {
      const label = c || '全部题型';
      return '<button class="pill-tab' + (state.filterCategory === c ? ' active' : '') + '" data-sl-cat="' + esc(c) + '">' + esc(label) + '</button>';
    }).join('');

    const themeOpts = ['<option value="">全部高频主题</option>'].concat(
      state.themes.map(function (t) {
        return '<option value="' + esc(t) + '"' + (state.filterTheme === t ? ' selected' : '') + '>' + esc(t) + '</option>';
      })
    ).join('');

    const cardsHtml = filtered.length === 0
      ? '<div class="empty-state"><div class="empty-state-icon">📜</div><h3>没有匹配的范文</h3><p>试试清空搜索关键词或切换其他题型/主题。</p></div>'
      : '<div class="essay-list-grid">' +
          filtered.map(function (e) {
            const coreThesis = (e.analysis && e.analysis.core_thesis) || e.subtitle || '';
            const catCls = e.category === '大作文' ? 'badge-indigo' : 'badge-jade';
            return (
              '<article class="essay-card" data-open-essay="' + esc(e.id) + '">' +
                '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
                  '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                    '<span class="badge ' + catCls + '">' + esc(e.category) + '</span>' +
                    '<span class="badge badge-gold">' + esc(e.theme) + '</span>' +
                  '</div>' +
                  '<span class="badge badge-neutral">' + esc(e.score_ref || '一类文示范') + '</span>' +
                '</div>' +
                '<h3 class="essay-card-title">' + esc(e.title) + '</h3>' +
                (e.subtitle ? '<div style="font-size:13px;color:var(--ink-secondary);">' + esc(e.subtitle) + '</div>' : '') +
                '<div style="font-size:13px;color:var(--ink-secondary);background:#faf9f5;padding:9px 11px;border-radius:6px;border-left:3px solid var(--indigo-border);flex:1;">' +
                  '<strong>核心立意：</strong>' + esc(coreThesis) +
                '</div>' +
                '<div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;color:var(--ink-muted);padding-top:4px;">' +
                  '<span>' + esc(e.exam_tag || '国考/省考高频') + ' · 约 ' + esc(e.word_count || 1000) + ' 字</span>' +
                  '<span style="color:var(--indigo);font-weight:600;">精读与批注 →</span>' +
                '</div>' +
              '</article>'
            );
          }).join('') +
        '</div>';

    return (
      '<div class="filter-toolbar">' +
        '<div class="pill-tabs" style="flex:1;">' + catPills + '</div>' +
        '<select id="sl-theme-select" class="select">' + themeOpts + '</select>' +
        '<input id="sl-search-input" class="input" type="search" placeholder="搜索标题、主题、关键词..." value="' + esc(state.filterQuery) + '" style="min-width:210px;" />' +
      '</div>' +
      cardsHtml
    );
  }

  function renderEssayReader(essay) {
    if (!state.container) return;
    const analysis = essay.analysis || {};
    const outline = Array.isArray(analysis.outline) ? analysis.outline : [];
    const highlights = Array.isArray(analysis.scoring_highlights) ? analysis.scoring_highlights : [];
    const paragraphs = Array.isArray(essay.paragraphs) ? essay.paragraphs : [];
    const goldenSentences = Array.isArray(essay.golden_sentences) ? essay.golden_sentences : [];
    const isShortAnswer = essay.category !== '大作文';

    const outlineHtml = outline.length
      ? '<div class="outline-flow">' +
          outline.map(function (o) {
            return (
              '<div class="outline-step-card">' +
                '<div class="outline-step-part">' + esc(o.part) + '</div>' +
                '<div style="font-size:13px;color:var(--ink-primary);">' + esc(o.content) + '</div>' +
              '</div>'
            );
          }).join('') +
        '</div>'
      : '';

    const paraHtml = paragraphs.map(function (p) {
      const roleCls = state.showRoles ? (' role-' + (p.role_type || 'body')) : '';
      const roleHeader = state.showRoles && p.role
        ? '<div style="margin-bottom:8px;"><span class="badge ' + roleBadgeClass(p.role_type) + '">' + esc(p.role) + '</span></div>'
        : '';
      const textHtml = highlightPhrases(p.text, p.key_phrases);
      const commentHtml = state.showComments && p.comment
        ? '<aside class="essay-comment-card">' +
            '<div class="essay-comment-title">🖋 名师批注旁白</div>' +
            '<div>' + esc(p.comment) + '</div>' +
          '</aside>'
        : '';

      return (
        '<div class="essay-paragraph-row' + (state.showComments && p.comment ? ' with-comments' : '') + '">' +
          '<div class="essay-para-card' + roleCls + '">' +
            roleHeader +
            '<div class="essay-para-text' + (isShortAnswer ? ' no-indent' : '') + '">' + textHtml + '</div>' +
          '</div>' +
          commentHtml +
        '</div>'
      );
    }).join('');

    const goldenHtml = goldenSentences.length
      ? '<div class="card" style="margin-top:20px;">' +
          '<h3 class="section-title">✨ 本篇精选高分金句（一键收藏至我的金句本）</h3>' +
          goldenSentences.map(function (gs, idx) {
            const saved = state.bookmarkedSet.has(gs.text);
            return (
              '<div class="golden-sentence-card">' +
                '<div style="flex:1;">' +
                  '<div class="golden-sentence-text">“' + esc(gs.text) + '”</div>' +
                  '<div style="font-size:12.5px;color:var(--ink-secondary);">' +
                    '<span class="badge badge-gold" style="margin-right:6px;">' + esc(gs.theme || essay.theme) + '</span>' +
                    '适用场景：' + esc(gs.usage || '开头破题 / 结尾升华') +
                  '</div>' +
                '</div>' +
                '<div style="display:flex;gap:6px;flex-shrink:0;">' +
                  '<button class="btn btn-outline btn-sm" data-copy-text="' + esc(gs.text) + '">复制</button>' +
                  '<button class="btn ' + (saved ? 'btn-jade' : 'btn-primary') + ' btn-sm" data-save-gs="' + idx + '"' + (saved ? ' disabled' : '') + '>' +
                    (saved ? '★ 已收藏' : '☆ 收藏到金句本') +
                  '</button>' +
                '</div>' +
              '</div>'
            );
          }).join('') +
        '</div>'
      : '';

    state.container.innerHTML =
      '<div class="essay-reader-wrap">' +
        '<div style="margin-bottom:12px;">' +
          '<button class="btn btn-outline btn-sm" id="sl-back-list">← 返回范文列表</button>' +
        '</div>' +

        '<div class="essay-paper-header">' +
          '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<span class="badge badge-indigo">' + esc(essay.category) + '</span>' +
            '<span class="badge badge-gold">' + esc(essay.theme) + '</span>' +
            '<span class="badge badge-jade">' + esc(essay.score_ref || '一类文示范') + '</span>' +
            '<span class="badge badge-neutral">' + esc(essay.exam_tag || '') + ' · ' + esc(essay.word_count || 0) + ' 字</span>' +
          '</div>' +
          '<h2 class="essay-main-title">' + esc(essay.title) + '</h2>' +
          (essay.subtitle ? '<div class="essay-subtitle">' + esc(essay.subtitle) + '</div>' : '') +
          (essay.prompt ? '<div class="essay-prompt-box"><strong>题目要求：</strong>' + esc(essay.prompt) + '</div>' : '') +
        '</div>' +

        '<details class="card" style="margin-bottom:16px;" open>' +
          '<summary style="cursor:pointer;font-weight:700;font-size:15.5px;color:var(--indigo);">🧭 审题立意与结构导图（先学框架，再读行文）</summary>' +
          '<div style="margin-top:14px;">' +
            '<div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:10px;">' +
              '<div style="flex:1.4;min-width:240px;background:var(--indigo-soft);border:1px solid var(--indigo-border);border-radius:8px;padding:11px 14px;">' +
                '<div style="font-size:12px;font-weight:700;color:var(--indigo);">核心总论点</div>' +
                '<div style="font-weight:600;margin-top:3px;">' + esc(analysis.core_thesis || '') + '</div>' +
              '</div>' +
              '<div style="flex:1;min-width:200px;background:#faf9f5;border:1px solid var(--border-color);border-radius:8px;padding:11px 14px;">' +
                '<div style="font-size:12px;font-weight:700;color:var(--ink-muted);">谋篇布局</div>' +
                '<div style="font-weight:600;margin-top:3px;">' + esc(analysis.structure_type || '标准高分结构') + '</div>' +
              '</div>' +
            '</div>' +
            outlineHtml +
            (highlights.length
              ? '<div style="margin-top:10px;"><strong style="font-size:13.5px;color:var(--jade);">✓ 一类文得分亮点：</strong>' +
                  '<ul style="margin:6px 0 0;padding-left:20px;font-size:13.5px;">' +
                    highlights.map(function (h) { return '<li>' + esc(h) + '</li>'; }).join('') +
                  '</ul></div>'
              : '') +
            (analysis.pitfall_tips
              ? '<div style="margin-top:10px;background:var(--cinnabar-soft);border:1px solid var(--cinnabar-border);border-radius:6px;padding:9px 13px;font-size:13px;color:var(--cinnabar);"><strong>⚠ 审题避坑：</strong>' + esc(analysis.pitfall_tips) + '</div>'
              : '') +
          '</div>' +
        '</details>' +

        '<div class="essay-toolbar">' +
          '<strong style="font-size:14px;color:var(--ink-primary);">精读辅助开关</strong>' +
          '<div style="display:flex;gap:18px;flex-wrap:wrap;">' +
            '<label class="toggle-switch"><input type="checkbox" id="sl-tog-roles"' + (state.showRoles ? ' checked' : '') + ' /><span>结构色块标识</span></label>' +
            '<label class="toggle-switch"><input type="checkbox" id="sl-tog-hl"' + (state.showHighlights ? ' checked' : '') + ' /><span>高亮规范关键词</span></label>' +
            '<label class="toggle-switch"><input type="checkbox" id="sl-tog-comments"' + (state.showComments ? ' checked' : '') + ' /><span>名师批注旁白</span></label>' +
          '</div>' +
        '</div>' +

        '<div>' + paraHtml + '</div>' +
        goldenHtml +
      '</div>';

    document.getElementById('sl-back-list').addEventListener('click', function () {
      state.activeEssayId = null;
      renderView();
    });

    document.getElementById('sl-tog-roles').addEventListener('change', function (e) {
      state.showRoles = e.target.checked;
      renderEssayReader(essay);
    });
    document.getElementById('sl-tog-hl').addEventListener('change', function (e) {
      state.showHighlights = e.target.checked;
      renderEssayReader(essay);
    });
    document.getElementById('sl-tog-comments').addEventListener('change', function (e) {
      state.showComments = e.target.checked;
      renderEssayReader(essay);
    });

    state.container.querySelectorAll('[data-copy-text]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        copyToClipboard(btn.getAttribute('data-copy-text'));
      });
    });

    state.container.querySelectorAll('[data-save-gs]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const idx = Number(btn.getAttribute('data-save-gs'));
        const gs = goldenSentences[idx];
        if (!gs) return;
        await addBookmark({
          kind: 'golden_sentence',
          title: essay.title,
          content: gs.text,
          tag: gs.theme || essay.theme || '申论金句'
        });
        renderEssayReader(essay);
      });
    });
  }

  function buildTermsHtml() {
    const termCats = [];
    state.standardTerms.forEach(function (t) {
      if (t.category && termCats.indexOf(t.category) === -1) termCats.push(t.category);
    });
    const q = state.termQuery.trim().toLowerCase();
    const filtered = state.standardTerms.filter(function (t) {
      if (state.termCategory && t.category !== state.termCategory) return false;
      if (q) {
        const hay = [t.category, t.colloquial, t.formal, t.tip].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    const catPills = [''].concat(termCats).map(function (c) {
      return '<button class="pill-tab' + (state.termCategory === c ? ' active' : '') + '" data-term-cat="' + esc(c) + '">' + esc(c || '全部分类') + '</button>';
    }).join('');

    const listHtml = filtered.length === 0
      ? '<div class="empty-state"><div class="empty-state-icon">🏛</div><h3>暂无匹配的规范词</h3></div>'
      : filtered.map(function (t) {
          const isMasked = state.maskMode && !state.revealedTerms.has(t.id);
          const isSaved = state.bookmarkedSet.has(t.formal);
          return (
            '<div class="term-card">' +
              '<div>' +
                '<span class="badge badge-neutral" style="margin-bottom:6px;">' + esc(t.category || '高频表达') + '</span>' +
                '<div style="font-size:12.5px;color:var(--ink-muted);margin-bottom:3px;">材料大白话：</div>' +
                '<div style="font-weight:600;color:var(--ink-primary);">' + esc(t.colloquial) + '</div>' +
                (t.tip ? '<div style="font-size:12.5px;color:var(--gold);margin-top:8px;">💡 ' + esc(t.tip) + '</div>' : '') +
              '</div>' +
              '<div>' +
                '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:5px;">' +
                  '<span style="font-size:12.5px;font-weight:700;color:var(--indigo);">申论规范词（得分表述）：</span>' +
                  '<button class="btn btn-ghost btn-sm" data-save-term="' + esc(t.id) + '"' + (isSaved ? ' disabled' : '') + '>' + (isSaved ? '★ 已收藏' : '☆ 收藏') + '</button>' +
                '</div>' +
                '<div class="term-formal-box' + (isMasked ? ' masked' : '') + '" data-toggle-mask="' + esc(t.id) + '">' +
                  '<strong style="color:var(--indigo);font-size:14.5px;">' + esc(t.formal) + '</strong>' +
                '</div>' +
              '</div>' +
            '</div>'
          );
        }).join('');

    return (
      '<div class="filter-toolbar">' +
        '<div class="pill-tabs" style="flex:1;">' + catPills + '</div>' +
        '<label class="toggle-switch"><input type="checkbox" id="sl-mask-toggle"' + (state.maskMode ? ' checked' : '') + ' /><span>遮罩背诵模式</span></label>' +
        (state.maskMode ? '<button class="btn btn-outline btn-sm" id="sl-mask-reset">全部重新遮罩</button>' : '') +
        '<input id="sl-term-search" class="input" type="search" placeholder="搜索大白话或规范词..." value="' + esc(state.termQuery) + '" style="min-width:190px;" />' +
      '</div>' +
      listHtml
    );
  }

  function buildMethodsHtml() {
    if (state.writingMethods.length === 0) {
      return '<div class="empty-state"><div class="empty-state-icon">🧭</div><h3>暂无写作方法论内容</h3></div>';
    }
    return (
      '<div class="handbook-grid">' +
        state.writingMethods.map(function (m, idx) {
          const steps = Array.isArray(m.steps) ? m.steps : [];
          return (
            '<div class="card">' +
              '<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">' +
                '<span class="badge badge-indigo">技法 0' + (idx + 1) + '</span>' +
                '<h3 style="margin:0;font-size:16.5px;">' + esc(m.title) + '</h3>' +
              '</div>' +
              (m.summary ? '<p style="font-size:13.5px;color:var(--ink-secondary);margin-bottom:10px;">' + esc(m.summary) + '</p>' : '') +
              '<ol class="teach-steps-list" style="font-size:13.5px;line-height:1.7;">' +
                steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') +
              '</ol>' +
            '</div>'
          );
        }).join('') +
      '</div>'
    );
  }

  function buildBookmarksHtml() {
    const q = state.bookmarkQuery.trim().toLowerCase();
    const filtered = state.bookmarks.filter(function (b) {
      if (!q) return true;
      return [b.title, b.content, b.tag].join(' ').toLowerCase().indexOf(q) !== -1;
    });

    const addFormHtml =
      '<div class="card" style="margin-bottom:16px;">' +
        '<h3 class="section-title">＋ 手动摘录一条金句或规范表述</h3>' +
        '<div style="display:grid;grid-template-columns:1fr 180px;gap:10px;margin-bottom:10px;">' +
          '<input id="bm-new-title" class="input" placeholder="来源/标题（如：人民日报时评、基层治理大作文）" />' +
          '<input id="bm-new-tag" class="input" placeholder="主题标签（如：新质生产力）" />' +
        '</div>' +
        '<div style="display:flex;gap:10px;align-items:flex-end;">' +
          '<textarea id="bm-new-content" class="textarea" rows="2" placeholder="输入你想背诵积累的高分金句或规范词..."></textarea>' +
          '<button id="bm-add-btn" class="btn btn-primary">存入金句本</button>' +
        '</div>' +
      '</div>';

    const listHtml = filtered.length === 0
      ? '<div class="empty-state"><div class="empty-state-icon">★</div><h3>金句本还是空的</h3><p>去“优秀范文精读”或“规范词对照库”一键收藏喜欢的表达吧。</p></div>'
      : filtered.map(function (b) {
          return (
            '<div class="golden-sentence-card">' +
              '<div style="flex:1;">' +
                '<div class="golden-sentence-text">' + esc(b.content) + '</div>' +
                '<div style="font-size:12.5px;color:var(--ink-muted);display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
                  '<span class="badge badge-gold">' + esc(b.tag || '申论积累') + '</span>' +
                  '<span>出处：' + esc(b.title || '个人摘录') + '</span>' +
                  '<span>' + esc(global.App.formatDate(b.created_at)) + '</span>' +
                '</div>' +
              '</div>' +
              '<div style="display:flex;gap:6px;flex-shrink:0;">' +
                '<button class="btn btn-outline btn-sm" data-copy-text="' + esc(b.content) + '">复制</button>' +
                '<button class="btn btn-ghost btn-sm" style="color:var(--cinnabar);" data-del-bm="' + esc(b.id) + '">删除</button>' +
              '</div>' +
            '</div>'
          );
        }).join('');

    return (
      addFormHtml +
      '<div class="filter-toolbar">' +
        '<strong style="flex:1;">已收藏 ' + state.bookmarks.length + ' 条积累素材</strong>' +
        '<input id="bm-search-input" class="input" type="search" placeholder="搜索收藏的金句、标签..." value="' + esc(state.bookmarkQuery) + '" style="min-width:220px;" />' +
      '</div>' +
      listHtml
    );
  }

  function bindCurrentTabEvents() {
    if (!state.container) return;

    if (state.subTab === 'essays') {
      state.container.querySelectorAll('[data-sl-cat]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.filterCategory = btn.getAttribute('data-sl-cat');
          renderView();
        });
      });
      const themeSel = document.getElementById('sl-theme-select');
      if (themeSel) {
        themeSel.addEventListener('change', function (e) {
          state.filterTheme = e.target.value;
          renderView();
        });
      }
      const searchIn = document.getElementById('sl-search-input');
      if (searchIn) {
        searchIn.addEventListener('input', function (e) {
          state.filterQuery = e.target.value;
          renderView();
          const el = document.getElementById('sl-search-input');
          if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
        });
      }
      state.container.querySelectorAll('[data-open-essay]').forEach(function (card) {
        card.addEventListener('click', function () {
          state.activeEssayId = card.getAttribute('data-open-essay');
          renderView();
          const mainEl = document.getElementById('main-content');
          if (mainEl) mainEl.scrollTop = 0;
        });
      });
    } else if (state.subTab === 'terms') {
      state.container.querySelectorAll('[data-term-cat]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.termCategory = btn.getAttribute('data-term-cat');
          renderView();
        });
      });
      const maskTog = document.getElementById('sl-mask-toggle');
      if (maskTog) {
        maskTog.addEventListener('change', function (e) {
          state.maskMode = e.target.checked;
          state.revealedTerms.clear();
          renderView();
        });
      }
      const maskReset = document.getElementById('sl-mask-reset');
      if (maskReset) {
        maskReset.addEventListener('click', function () {
          state.revealedTerms.clear();
          renderView();
        });
      }
      const termSearch = document.getElementById('sl-term-search');
      if (termSearch) {
        termSearch.addEventListener('input', function (e) {
          state.termQuery = e.target.value;
          renderView();
          const el = document.getElementById('sl-term-search');
          if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
        });
      }
      state.container.querySelectorAll('[data-toggle-mask]').forEach(function (box) {
        box.addEventListener('click', function () {
          if (!state.maskMode) return;
          const id = box.getAttribute('data-toggle-mask');
          if (state.revealedTerms.has(id)) state.revealedTerms.delete(id);
          else state.revealedTerms.add(id);
          renderView();
        });
      });
      state.container.querySelectorAll('[data-save-term]').forEach(function (btn) {
        btn.addEventListener('click', async function () {
          const id = btn.getAttribute('data-save-term');
          const term = state.standardTerms.find(function (t) { return t.id === id; });
          if (!term) return;
          await addBookmark({
            kind: 'standard_term',
            title: '规范词：' + term.colloquial,
            content: term.formal,
            tag: term.category || '规范词'
          });
          renderView();
        });
      });
    } else if (state.subTab === 'bookmarks') {
      const bmSearch = document.getElementById('bm-search-input');
      if (bmSearch) {
        bmSearch.addEventListener('input', function (e) {
          state.bookmarkQuery = e.target.value;
          renderView();
          const el = document.getElementById('bm-search-input');
          if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
        });
      }
      const addBtn = document.getElementById('bm-add-btn');
      if (addBtn) {
        addBtn.addEventListener('click', async function () {
          const title = (document.getElementById('bm-new-title').value || '').trim() || '个人摘录';
          const tag = (document.getElementById('bm-new-tag').value || '').trim() || '申论积累';
          const content = (document.getElementById('bm-new-content').value || '').trim();
          if (!content) {
            global.App.toast('请输入要收藏的金句或规范词内容', 'error');
            return;
          }
          await addBookmark({ kind: 'golden_sentence', title: title, content: content, tag: tag });
          renderView();
        });
      }
      state.container.querySelectorAll('[data-copy-text]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          copyToClipboard(btn.getAttribute('data-copy-text'));
        });
      });
      state.container.querySelectorAll('[data-del-bm]').forEach(function (btn) {
        btn.addEventListener('click', async function () {
          const id = btn.getAttribute('data-del-bm');
          try {
            await global.App.api('/api/bookmarks/' + encodeURIComponent(id), { method: 'DELETE' });
            await loadData();
            renderView();
            global.App.toast('已从金句本移除', 'info');
          } catch (err) {
            global.App.toast('删除失败：' + err.message, 'error');
          }
        });
      });
    }
  }

  async function addBookmark(payload) {
    try {
      await global.App.api('/api/bookmarks', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      await loadData();
      global.App.toast('已收藏到“我的金句本”', 'success');
    } catch (err) {
      global.App.toast('收藏失败：' + err.message, 'error');
    }
  }

  function copyToClipboard(text) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        global.App.toast('已复制到剪贴板', 'success');
      }).catch(function () {
        fallbackCopy(text);
      });
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      global.App.toast('已复制到剪贴板', 'success');
    } catch (e) {
      global.App.toast('复制失败，请手动选中复制', 'error');
    }
    document.body.removeChild(ta);
  }

  global.ShenlunModule = {
    render: render
  };
})(window);
