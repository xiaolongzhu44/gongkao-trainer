/* ==========================================================================
   SVG Graphics & Chart Engine for 公考基本功刷题助手
   Renders 120x120 graphic reasoning figures (sequence, analog, grid3x3,
   classification) and responsive bar / line / pie charts for data analysis.
   Zero external dependencies.
   ========================================================================== */

(function (global) {
  'use strict';

  const PALETTE = [
    '#234785', // Scholar Indigo
    '#1f7a5c', // Jade Green
    '#b7791f', // Warm Gold
    '#c83e37', // Cinnabar Red
    '#5c6bc0', // Soft Slate Blue
    '#2f8592', // Teal
    '#8c5a3c', // Study Wood
    '#6b7280'  // Neutral Slate
  ];

  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function num(val, fallback) {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function formatPoints(pts) {
    if (!pts) return '';
    if (typeof pts === 'string') return pts.trim();
    if (Array.isArray(pts)) {
      return pts
        .map(function (p) {
          if (Array.isArray(p) && p.length >= 2) {
            return num(p[0], 0) + ',' + num(p[1], 0);
          }
          if (p && typeof p === 'object') {
            return num(p.x, 0) + ',' + num(p.y, 0);
          }
          return '';
        })
        .filter(Boolean)
        .join(' ');
    }
    return '';
  }

  function computePointsCenter(pts) {
    if (!Array.isArray(pts) || pts.length === 0) return [60, 60];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    pts.forEach(function (p) {
      const x = Array.isArray(p) ? num(p[0], 60) : num(p && p.x, 60);
      const y = Array.isArray(p) ? num(p[1], 60) : num(p && p.y, 60);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    });
    if (!Number.isFinite(minX)) return [60, 60];
    return [(minX + maxX) / 2, (minY + maxY) / 2];
  }

  function rotationAttr(rot, cx, cy) {
    const r = num(rot, 0);
    if (!r) return '';
    return ' transform="rotate(' + r + ' ' + num(cx, 60) + ' ' + num(cy, 60) + ')"';
  }

  function dashAttr(dash) {
    if (!dash) return '';
    if (typeof dash === 'string') return ' stroke-dasharray="' + esc(dash) + '"';
    return ' stroke-dasharray="5,4"';
  }

  function renderShape(s) {
    if (!s || typeof s !== 'object') return '';
    const type = String(s.type || '').toLowerCase();
    const stroke = s.stroke !== undefined ? s.stroke : '#1e293b';
    const sw = num(s.sw !== undefined ? s.sw : s.strokeWidth, 2.2);
    const fill = s.fill !== undefined ? s.fill : 'none';
    const opacity = s.opacity !== undefined ? ' opacity="' + num(s.opacity, 1) + '"' : '';

    switch (type) {
      case 'rect': {
        const x = num(s.x, 20);
        const y = num(s.y, 20);
        const w = num(s.w !== undefined ? s.w : s.width, 80);
        const h = num(s.h !== undefined ? s.h : s.height, 80);
        const rx = num(s.rx, 0);
        const rcx = s.rotCx !== undefined ? num(s.rotCx, x + w / 2) : x + w / 2;
        const rcy = s.rotCy !== undefined ? num(s.rotCy, y + h / 2) : y + h / 2;
        return (
          '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '"' +
          (rx ? ' rx="' + rx + '"' : '') +
          ' fill="' + esc(fill) + '" stroke="' + esc(stroke) + '" stroke-width="' + sw + '"' +
          dashAttr(s.dash) + rotationAttr(s.rot, rcx, rcy) + opacity + ' />'
        );
      }

      case 'circle': {
        const cx = num(s.cx, 60);
        const cy = num(s.cy, 60);
        const r = num(s.r, 30);
        return (
          '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '"' +
          ' fill="' + esc(fill) + '" stroke="' + esc(stroke) + '" stroke-width="' + sw + '"' +
          dashAttr(s.dash) + rotationAttr(s.rot, 60, 60) + opacity + ' />'
        );
      }

      case 'ellipse': {
        const cx = num(s.cx, 60);
        const cy = num(s.cy, 60);
        const rx = num(s.rx, 35);
        const ry = num(s.ry, 22);
        return (
          '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '"' +
          ' fill="' + esc(fill) + '" stroke="' + esc(stroke) + '" stroke-width="' + sw + '"' +
          dashAttr(s.dash) + rotationAttr(s.rot, cx, cy) + opacity + ' />'
        );
      }

      case 'line': {
        const x1 = num(s.x1, 20);
        const y1 = num(s.y1, 60);
        const x2 = num(s.x2, 100);
        const y2 = num(s.y2, 60);
        const rcx = s.rotCx !== undefined ? num(s.rotCx, 60) : 60;
        const rcy = s.rotCy !== undefined ? num(s.rotCy, 60) : 60;
        return (
          '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '"' +
          ' stroke="' + esc(stroke) + '" stroke-width="' + sw + '" stroke-linecap="round"' +
          dashAttr(s.dash) + rotationAttr(s.rot, rcx, rcy) + opacity + ' />'
        );
      }

      case 'polygon': {
        const ptsStr = formatPoints(s.points);
        if (!ptsStr) return '';
        const center = Array.isArray(s.points) ? computePointsCenter(s.points) : [60, 60];
        const rcx = s.cx !== undefined ? num(s.cx, center[0]) : center[0];
        const rcy = s.cy !== undefined ? num(s.cy, center[1]) : center[1];
        return (
          '<polygon points="' + esc(ptsStr) + '"' +
          ' fill="' + esc(fill) + '" stroke="' + esc(stroke) + '" stroke-width="' + sw + '"' +
          ' stroke-linejoin="round"' +
          dashAttr(s.dash) + rotationAttr(s.rot, rcx, rcy) + opacity + ' />'
        );
      }

      case 'polyline': {
        const ptsStr = formatPoints(s.points);
        if (!ptsStr) return '';
        const center = Array.isArray(s.points) ? computePointsCenter(s.points) : [60, 60];
        return (
          '<polyline points="' + esc(ptsStr) + '"' +
          ' fill="' + esc(s.fill !== undefined ? s.fill : 'none') + '"' +
          ' stroke="' + esc(stroke) + '" stroke-width="' + sw + '"' +
          ' stroke-linecap="round" stroke-linejoin="round"' +
          dashAttr(s.dash) + rotationAttr(s.rot, center[0], center[1]) + opacity + ' />'
        );
      }

      case 'path': {
        const d = s.d ? String(s.d) : '';
        if (!d) return '';
        return (
          '<path d="' + esc(d) + '"' +
          ' fill="' + esc(fill) + '" stroke="' + esc(stroke) + '" stroke-width="' + sw + '"' +
          ' stroke-linecap="round" stroke-linejoin="round"' +
          dashAttr(s.dash) + rotationAttr(s.rot, num(s.cx, 60), num(s.cy, 60)) + opacity + ' />'
        );
      }

      case 'grid': {
        const rows = Math.max(1, Math.floor(num(s.rows, 3)));
        const cols = Math.max(1, Math.floor(num(s.cols, 3)));
        const gx = num(s.x, 15);
        const gy = num(s.y, 15);
        const gw = num(s.w !== undefined ? s.w : s.size, 90);
        const gh = num(s.h !== undefined ? s.h : s.size, 90);
        const cellW = gw / cols;
        const cellH = gh / rows;
        const fillColor = s.fillColor || '#1e293b';
        const dotColor = s.dotColor || '#1e293b';
        const gridStroke = s.stroke || '#475569';
        const gridSw = num(s.sw, 1.5);
        const parts = [];

        // Base white background for grid
        parts.push(
          '<rect x="' + gx + '" y="' + gy + '" width="' + gw + '" height="' + gh + '" fill="#ffffff" stroke="' + esc(gridStroke) + '" stroke-width="' + gridSw + '" />'
        );

        // Filled cells
        if (Array.isArray(s.filled)) {
          s.filled.forEach(function (rc) {
            if (!Array.isArray(rc) || rc.length < 2) return;
            const r = Math.floor(num(rc[0], -1));
            const c = Math.floor(num(rc[1], -1));
            const cFill = rc[2] || fillColor;
            if (r >= 0 && r < rows && c >= 0 && c < cols) {
              parts.push(
                '<rect x="' + (gx + c * cellW).toFixed(2) + '" y="' + (gy + r * cellH).toFixed(2) +
                '" width="' + cellW.toFixed(2) + '" height="' + cellH.toFixed(2) +
                '" fill="' + esc(cFill) + '" />'
              );
            }
          });
        }

        // Grid interior lines
        for (let r = 1; r < rows; r++) {
          const ly = (gy + r * cellH).toFixed(2);
          parts.push(
            '<line x1="' + gx + '" y1="' + ly + '" x2="' + (gx + gw) + '" y2="' + ly +
            '" stroke="' + esc(gridStroke) + '" stroke-width="' + gridSw + '" />'
          );
        }
        for (let c = 1; c < cols; c++) {
          const lx = (gx + c * cellW).toFixed(2);
          parts.push(
            '<line x1="' + lx + '" y1="' + gy + '" x2="' + lx + '" y2="' + (gy + gh) +
            '" stroke="' + esc(gridStroke) + '" stroke-width="' + gridSw + '" />'
          );
        }

        // Outer border crisp redraw
        parts.push(
          '<rect x="' + gx + '" y="' + gy + '" width="' + gw + '" height="' + gh + '" fill="none" stroke="' + esc(gridStroke) + '" stroke-width="' + gridSw + '" />'
        );

        // Dots inside cells
        if (Array.isArray(s.dots)) {
          const defaultR = Math.min(cellW, cellH) * 0.28;
          s.dots.forEach(function (rc) {
            if (!Array.isArray(rc) || rc.length < 2) return;
            const r = Math.floor(num(rc[0], -1));
            const c = Math.floor(num(rc[1], -1));
            const dColor = rc[2] || dotColor;
            if (r >= 0 && r < rows && c >= 0 && c < cols) {
              const dcx = (gx + (c + 0.5) * cellW).toFixed(2);
              const dcy = (gy + (r + 0.5) * cellH).toFixed(2);
              const dr = num(s.dotRadius, defaultR).toFixed(2);
              const isHollow = dColor === 'none' || dColor === '#ffffff' || dColor === 'white';
              parts.push(
                '<circle cx="' + dcx + '" cy="' + dcy + '" r="' + dr + '" fill="' + esc(dColor) + '"' +
                (isHollow ? ' stroke="#1e293b" stroke-width="1.8"' : '') + ' />'
              );
            }
          });
        }

        const rot = num(s.rot, 0);
        if (rot) {
          return '<g' + rotationAttr(rot, gx + gw / 2, gy + gh / 2) + '>' + parts.join('') + '</g>';
        }
        return '<g>' + parts.join('') + '</g>';
      }

      case 'arrow': {
        const x1 = num(s.x1, 25);
        const y1 = num(s.y1, 60);
        const x2 = num(s.x2, 95);
        const y2 = num(s.y2, 60);
        const arrowSw = num(s.sw, 2.4);
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const headLen = num(s.headSize, 11);
        const spread = Math.PI / 6;
        const hx1 = x2 - headLen * Math.cos(angle - spread);
        const hy1 = y2 - headLen * Math.sin(angle - spread);
        const hx2 = x2 - headLen * Math.cos(angle + spread);
        const hy2 = y2 - headLen * Math.sin(angle + spread);
        // Shorten shaft slightly so it doesn't poke past triangular tip
        const sx2 = x2 - (headLen * 0.55) * Math.cos(angle);
        const sy2 = y2 - (headLen * 0.55) * Math.sin(angle);

        const shaft =
          '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + sx2.toFixed(2) + '" y2="' + sy2.toFixed(2) + '"' +
          ' stroke="' + esc(stroke) + '" stroke-width="' + arrowSw + '" stroke-linecap="round"' +
          dashAttr(s.dash) + ' />';
        const head =
          '<polygon points="' +
          x2.toFixed(2) + ',' + y2.toFixed(2) + ' ' +
          hx1.toFixed(2) + ',' + hy1.toFixed(2) + ' ' +
          hx2.toFixed(2) + ',' + hy2.toFixed(2) + '"' +
          ' fill="' + esc(stroke) + '" />';
        const rot = num(s.rot, 0);
        return '<g' + rotationAttr(rot, 60, 60) + opacity + '>' + shaft + head + '</g>';
      }

      case 'star': {
        const cx = num(s.cx, 60);
        const cy = num(s.cy, 60);
        const outerR = num(s.r, 30);
        const innerR = num(s.innerR, outerR * 0.42);
        const nPts = Math.max(3, Math.floor(num(s.points, 5)));
        const pts = [];
        for (let i = 0; i < nPts * 2; i++) {
          const rad = i % 2 === 0 ? outerR : innerR;
          const ang = -Math.PI / 2 + (i * Math.PI) / nPts;
          pts.push((cx + rad * Math.cos(ang)).toFixed(2) + ',' + (cy + rad * Math.sin(ang)).toFixed(2));
        }
        return (
          '<polygon points="' + pts.join(' ') + '"' +
          ' fill="' + esc(fill) + '" stroke="' + esc(stroke) + '" stroke-width="' + sw + '"' +
          ' stroke-linejoin="round"' +
          rotationAttr(s.rot, cx, cy) + opacity + ' />'
        );
      }

      case 'text': {
        const x = num(s.x, 60);
        const y = num(s.y, 60);
        const fontSize = num(s.size !== undefined ? s.size : s.fontSize, 28);
        const tFill = s.fill !== undefined ? s.fill : '#1e293b';
        const weight = s.weight || '600';
        const txt = s.text !== undefined ? String(s.text) : '';
        return (
          '<text x="' + x + '" y="' + y + '"' +
          ' font-size="' + fontSize + '" font-weight="' + esc(weight) + '"' +
          ' fill="' + esc(tFill) + '"' +
          ' text-anchor="middle" dominant-baseline="central"' +
          ' font-family="Microsoft YaHei UI, PingFang SC, sans-serif"' +
          rotationAttr(s.rot, x, y) + opacity + '>' + esc(txt) + '</text>'
        );
      }

      default:
        return '';
    }
  }

  /**
   * Render a single 120x120 graphic reasoning cell as an SVG string.
   * @param {Object} cellSpec - {shapes: [...], questionMark?: bool, label?: string}
   * @param {number} [size=110] - CSS pixel width/height
   * @param {Object} [opts] - {showLabel?: boolean}
   */
  function renderCell(cellSpec, size, opts) {
    const px = num(size, 110);
    const options = opts || {};
    const showLabel = options.showLabel !== false;

    if (!cellSpec || typeof cellSpec !== 'object') {
      return (
        '<svg class="svg-cell-el" viewBox="0 0 120 120" width="' + px + '" height="' + px + '" xmlns="http://www.w3.org/2000/svg">' +
        '<rect x="2" y="2" width="116" height="116" rx="8" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5" stroke-dasharray="4,4" />' +
        '</svg>'
      );
    }

    if (cellSpec.questionMark) {
      return (
        '<svg class="svg-cell-el svg-cell-qmark" viewBox="0 0 120 120" width="' + px + '" height="' + px + '" xmlns="http://www.w3.org/2000/svg">' +
        '<rect x="3" y="3" width="114" height="114" rx="10" fill="#eef3fb" stroke="#234785" stroke-width="2" stroke-dasharray="6,4" />' +
        '<text x="60" y="63" font-size="48" font-weight="700" fill="#234785" text-anchor="middle" dominant-baseline="central" font-family="Microsoft YaHei UI, sans-serif">?</text>' +
        '</svg>'
      );
    }

    const shapes = Array.isArray(cellSpec.shapes) ? cellSpec.shapes : [];
    const shapesSvg = shapes.map(renderShape).join('');

    let labelSvg = '';
    if (showLabel && cellSpec.label) {
      labelSvg =
        '<g>' +
        '<rect x="4" y="4" width="24" height="22" rx="6" fill="#234785" opacity="0.92" />' +
        '<text x="16" y="15.5" font-size="13" font-weight="700" fill="#ffffff" text-anchor="middle" dominant-baseline="central">' +
        esc(cellSpec.label) +
        '</text></g>';
    }

    return (
      '<svg class="svg-cell-el" viewBox="0 0 120 120" width="' + px + '" height="' + px + '" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="1.5" y="1.5" width="117" height="117" rx="8" fill="#ffffff" stroke="#d8d3c8" stroke-width="1.5" />' +
      shapesSvg +
      labelSvg +
      '</svg>'
    );
  }

  /**
   * Render a complete graphic reasoning question layout.
   * Supports: sequence, analog, grid3x3, classification.
   */
  function renderQuestion(svgQuestion, cellSize) {
    if (!svgQuestion || !Array.isArray(svgQuestion.cells)) return '';
    const layout = svgQuestion.layout || 'sequence';
    const cells = svgQuestion.cells;

    if (layout === 'analog') {
      const sz = num(cellSize, 96);
      const firstGroup = cells.slice(0, 3).map(function (c) {
        return '<div class="gr-cell">' + renderCell(c, sz) + '</div>';
      }).join('');
      const secondGroup = cells.slice(3, 6).map(function (c) {
        return '<div class="gr-cell">' + renderCell(c, sz) + '</div>';
      }).join('');
      return (
        '<div class="gr-figure gr-layout-analog">' +
        '<div class="gr-analog-group">' + firstGroup + '</div>' +
        '<div class="gr-analog-divider" aria-hidden="true"><span></span></div>' +
        '<div class="gr-analog-group">' + secondGroup + '</div>' +
        '</div>'
      );
    }

    if (layout === 'grid3x3') {
      const sz = num(cellSize, 94);
      const gridHtml = cells.slice(0, 9).map(function (c) {
        return '<div class="gr-cell">' + renderCell(c, sz) + '</div>';
      }).join('');
      return '<div class="gr-figure gr-layout-grid3x3">' + gridHtml + '</div>';
    }

    if (layout === 'classification') {
      const sz = num(cellSize, 100);
      const clsHtml = cells.map(function (c, idx) {
        const lbl = (c && c.label) ? c.label : ['①', '②', '③', '④', '⑤', '⑥'][idx] || String(idx + 1);
        return (
          '<div class="gr-cell gr-class-item">' +
          renderCell(c, sz, { showLabel: false }) +
          '<div class="gr-class-label">' + esc(lbl) + '</div>' +
          '</div>'
        );
      }).join('');
      return '<div class="gr-figure gr-layout-classification">' + clsHtml + '</div>';
    }

    // Default: sequence
    const sz = num(cellSize, cells.length >= 6 ? 92 : 104);
    const seqHtml = cells.map(function (c) {
      return '<div class="gr-cell">' + renderCell(c, sz) + '</div>';
    }).join('');
    return '<div class="gr-figure gr-layout-sequence">' + seqHtml + '</div>';
  }

  /**
   * Format numeric values concisely for chart labels.
   */
  function fmtVal(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return String(v);
    if (Math.abs(n) >= 10000) return n.toFixed(0);
    if (Number.isInteger(n)) return String(n);
    return Number(n.toFixed(2)).toString();
  }

  /**
   * Compute nice Y-axis upper bound and tick step.
   */
  function niceScale(minV, maxV, ticks) {
    const t = ticks || 4;
    let lo = Math.min(0, minV);
    let hi = Math.max(0, maxV);
    if (hi === lo) hi = lo + 10;
    const range = hi - lo;
    const rawStep = range / t;
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / mag;
    let step;
    if (norm <= 1) step = 1 * mag;
    else if (norm <= 2) step = 2 * mag;
    else if (norm <= 2.5) step = 2.5 * mag;
    else if (norm <= 5) step = 5 * mag;
    else step = 10 * mag;

    const niceMin = Math.floor(lo / step) * step;
    const niceMax = Math.ceil(hi / step) * step;
    return { min: niceMin, max: niceMax, step: step };
  }

  /**
   * Render a responsive SVG chart (bar | line | pie) for Data Analysis materials.
   * @param {Object} chartSpec - {type, title, labels, values, unit}
   */
  function renderChart(chartSpec) {
    if (!chartSpec || typeof chartSpec !== 'object') return '';
    const type = String(chartSpec.type || 'bar').toLowerCase();
    const title = chartSpec.title || '';
    const unit = chartSpec.unit || '';
    const labels = Array.isArray(chartSpec.labels) ? chartSpec.labels : [];
    const values = Array.isArray(chartSpec.values) ? chartSpec.values.map(function (v) { return num(v, 0); }) : [];

    if (labels.length === 0 || values.length === 0) return '';

    const headerHtml =
      '<div class="da-chart-header">' +
      '<span class="da-chart-title">' + esc(title) + '</span>' +
      (unit ? '<span class="da-chart-unit">单位：' + esc(unit) + '</span>' : '') +
      '</div>';

    if (type === 'pie') {
      const total = values.reduce(function (a, b) { return a + Math.max(0, b); }, 0) || 1;
      const cx = 130, cy = 115, r = 86;
      let startAngle = -Math.PI / 2;
      const slices = [];
      const legendItems = [];

      values.forEach(function (val, idx) {
        const safeVal = Math.max(0, val);
        const ratio = safeVal / total;
        const angle = ratio * Math.PI * 2;
        const endAngle = startAngle + angle;
        const color = PALETTE[idx % PALETTE.length];

        if (ratio >= 0.9999) {
          slices.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + color + '" stroke="#ffffff" stroke-width="2" />');
        } else if (ratio > 0) {
          const x1 = cx + r * Math.cos(startAngle);
          const y1 = cy + r * Math.sin(startAngle);
          const x2 = cx + r * Math.cos(endAngle);
          const y2 = cy + r * Math.sin(endAngle);
          const largeArc = angle > Math.PI ? 1 : 0;
          const d = [
            'M', cx, cy,
            'L', x1.toFixed(2), y1.toFixed(2),
            'A', r, r, 0, largeArc, 1, x2.toFixed(2), y2.toFixed(2),
            'Z'
          ].join(' ');
          slices.push('<path d="' + d + '" fill="' + color + '" stroke="#ffffff" stroke-width="2" />');

          if (ratio >= 0.065) {
            const mid = startAngle + angle / 2;
            const lx = cx + r * 0.64 * Math.cos(mid);
            const ly = cy + r * 0.64 * Math.sin(mid);
            slices.push(
              '<text x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) +
              '" fill="#ffffff" font-size="11" font-weight="700" text-anchor="middle" dominant-baseline="central">' +
              (ratio * 100).toFixed(1) + '%</text>'
            );
          }
        }

        const pctStr = (ratio * 100).toFixed(1) + '%';
        legendItems.push(
          '<div class="da-pie-legend-item">' +
          '<span class="da-pie-dot" style="background:' + color + '"></span>' +
          '<span class="da-pie-name">' + esc(labels[idx] || '') + '</span>' +
          '<span class="da-pie-val">' + esc(fmtVal(val)) + (unit ? ' ' + esc(unit) : '') + ' (' + pctStr + ')</span>' +
          '</div>'
        );

        startAngle = endAngle;
      });

      const svg =
        '<svg class="da-chart-svg da-chart-pie" viewBox="0 0 260 230" xmlns="http://www.w3.org/2000/svg">' +
        slices.join('') +
        '</svg>';

      return (
        '<div class="da-chart-box">' +
        headerHtml +
        '<div class="da-pie-wrap">' +
        svg +
        '<div class="da-pie-legend">' + legendItems.join('') + '</div>' +
        '</div></div>'
      );
    }

    // Bar or Line chart
    const W = 560;
    const H = 260;
    const padL = 56;
    const padR = 24;
    const padT = 26;
    const padB = 46;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const minVal = Math.min.apply(null, values);
    const maxVal = Math.max.apply(null, values);
    const scale = niceScale(minVal, maxVal, 4);
    const span = (scale.max - scale.min) || 1;

    function yPos(v) {
      return padT + plotH - ((v - scale.min) / span) * plotH;
    }

    const gridSvg = [];
    const tickCount = Math.round((scale.max - scale.min) / scale.step);
    for (let i = 0; i <= tickCount; i++) {
      const tv = scale.min + i * scale.step;
      const py = yPos(tv);
      gridSvg.push(
        '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + py.toFixed(1) +
        '" stroke="' + (Math.abs(tv) < 1e-9 ? '#94a3b8' : '#e6e2d8') + '" stroke-width="' + (Math.abs(tv) < 1e-9 ? '1.3' : '1') + '" />'
      );
      gridSvg.push(
        '<text x="' + (padL - 8) + '" y="' + py.toFixed(1) + '" font-size="11" fill="#64748b" text-anchor="end" dominant-baseline="central">' +
        esc(fmtVal(tv)) + '</text>'
      );
    }

    // Y axis
    gridSvg.push(
      '<line x1="' + padL + '" y1="' + padT + '" x2="' + padL + '" y2="' + (padT + plotH) + '" stroke="#cbd5e1" stroke-width="1.2" />'
    );

    const dataSvg = [];
    const n = labels.length;
    const slotW = plotW / Math.max(1, n);

    if (type === 'line') {
      const pts = [];
      const areaPts = [];
      const baseY = yPos(Math.max(0, scale.min));

      values.forEach(function (v, idx) {
        const px = padL + slotW * (idx + 0.5);
        const py = yPos(v);
        pts.push(px.toFixed(1) + ',' + py.toFixed(1));
        areaPts.push(px.toFixed(1) + ',' + py.toFixed(1));
      });

      if (pts.length >= 2) {
        const firstX = (padL + slotW * 0.5).toFixed(1);
        const lastX = (padL + slotW * (n - 0.5)).toFixed(1);
        const areaPath = 'M ' + firstX + ',' + baseY.toFixed(1) + ' L ' + areaPts.join(' L ') + ' L ' + lastX + ',' + baseY.toFixed(1) + ' Z';
        dataSvg.push('<path d="' + areaPath + '" fill="#234785" opacity="0.09" />');
        dataSvg.push(
          '<polyline points="' + pts.join(' ') + '" fill="none" stroke="#234785" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" />'
        );
      }

      values.forEach(function (v, idx) {
        const px = padL + slotW * (idx + 0.5);
        const py = yPos(v);
        dataSvg.push('<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="4.5" fill="#ffffff" stroke="#234785" stroke-width="2.5" />');
        dataSvg.push(
          '<text x="' + px.toFixed(1) + '" y="' + (py - 11).toFixed(1) + '" font-size="11.5" font-weight="700" fill="#1e293b" text-anchor="middle">' +
          esc(fmtVal(v)) + '</text>'
        );
        dataSvg.push(
          '<text x="' + px.toFixed(1) + '" y="' + (padT + plotH + 18) + '" font-size="11.5" fill="#475569" text-anchor="middle">' +
          esc(labels[idx]) + '</text>'
        );
      });
    } else {
      // Bar chart
      const zeroY = yPos(0);
      const barW = Math.min(44, Math.max(18, slotW * 0.52));

      values.forEach(function (v, idx) {
        const cx = padL + slotW * (idx + 0.5);
        const bx = cx - barW / 2;
        const vy = yPos(v);
        const topY = Math.min(vy, zeroY);
        const barH = Math.max(2, Math.abs(zeroY - vy));
        const fill = idx === values.length - 1 ? '#1f7a5c' : '#234785';

        dataSvg.push(
          '<rect x="' + bx.toFixed(1) + '" y="' + topY.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + barH.toFixed(1) +
          '" rx="4" fill="' + fill + '" opacity="0.9" />'
        );
        const valY = v >= 0 ? topY - 7 : topY + barH + 14;
        dataSvg.push(
          '<text x="' + cx.toFixed(1) + '" y="' + valY.toFixed(1) + '" font-size="11.5" font-weight="700" fill="#1e293b" text-anchor="middle">' +
          esc(fmtVal(v)) + '</text>'
        );
        dataSvg.push(
          '<text x="' + cx.toFixed(1) + '" y="' + (padT + plotH + 18) + '" font-size="11.5" fill="#475569" text-anchor="middle">' +
          esc(labels[idx]) + '</text>'
        );
      });
    }

    const svg =
      '<svg class="da-chart-svg" viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg">' +
      gridSvg.join('') +
      dataSvg.join('') +
      '</svg>';

    return '<div class="da-chart-box">' + headerHtml + svg + '</div>';
  }

  global.SvgGraphics = {
    renderCell: renderCell,
    renderQuestion: renderQuestion,
    renderChart: renderChart,
    PALETTE: PALETTE
  };
})(window);
