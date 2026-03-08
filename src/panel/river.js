// --- 定数 ---

const DENSITY_DIVISOR = 5000;
const BASE_WIDTH = 30;
const SEGMENT_PADDING = 12;
const MARGIN_Y = 24;
const MAX_CANVAS_HEIGHT = 8000;

const SCALE_CONFIG = {
  day:   { divisor: 15, base: 30, minHeight: 50 },
  month: { divisor: 40, base: 15, minHeight: 20 },
  all:   { divisor: 80, base: 10, minHeight: 15 },
};

const SERVICE_COLORS = {
  claude: '#2563EB',
  chatgpt: '#10B981',
  gemini: '#F59E0B',
  perplexity: '#A855F7',
};

const TYPE_CONFIG = {
  normal: { widthMultiplier: 1.0, opacity: 0.3 },
  rapid:  { widthMultiplier: 0.6, opacity: 0.15 },
  deep:   { widthMultiplier: 1.3, opacity: 0.5 },
};

// --- ヘルパー ---

/**
 * HH:MM形式の時刻文字列を返す
 */
const formatTime = (timestamp) => {
  const d = new Date(timestamp);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
};

/**
 * hex色文字列をrgba文字列に変換
 */
const hexToRgba = (hex, alpha) => {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

/**
 * セグメントの高さを計算（scaleに応じて圧縮）
 */
const calcSegmentHeight = (duration, scale = 'day') => {
  const config = SCALE_CONFIG[scale] || SCALE_CONFIG.day;
  return Math.max(config.minHeight, duration / config.divisor + config.base);
};

// --- RiverRenderer ---

export class RiverRenderer {
  constructor(canvas) {
    this._canvas = canvas;
    this._ctx = canvas.getContext('2d');
    this._segments = [];
    this._scale = 'day';
  }

  /**
   * セグメント配列を受け取り、川を描画する
   * @param {Array} segments
   * @param {string} scale - 'day' | 'month' | 'all'（デフォルト: 'day'）
   */
  render(segments, scale = 'day') {
    this._segments = segments;
    this._scale = scale;

    if (!segments || segments.length === 0) {
      this._clear();
      return;
    }

    this._setupCanvas(segments, scale);
    this._clear();

    const dpr = window.devicePixelRatio || 1;
    this._ctx.scale(dpr, dpr);

    const canvasWidth = this._logicalWidth;
    const maxWidth = canvasWidth * 0.6;

    // 各セグメントのレイアウト情報を事前計算
    const layouts = this._computeLayouts(segments, canvasWidth, maxWidth, scale);

    // セグメント描画（Canvas高さ上限で打ち切り）
    for (let i = 0; i < layouts.length; i++) {
      if (layouts[i].y + layouts[i].height > this._logicalHeight) break;
      this._drawSegment(segments[i], layouts[i], i, canvasWidth);
    }

    // セグメント間の接続部描画
    for (let i = 0; i < layouts.length - 1; i++) {
      if (layouts[i + 1].y > this._logicalHeight) break;
      this._drawConnection(layouts[i], layouts[i + 1], canvasWidth);
    }
  }

  /**
   * canvas.parentElementの幅を取得し再設定。直前のsegmentsで再描画
   */
  resize() {
    this.render(this._segments, this._scale);
  }

  // --- private ---

  /**
   * canvasサイズをHiDPI対応で設定
   */
  _setupCanvas(segments, scale = 'day') {
    const dpr = window.devicePixelRatio || 1;
    const parent = this._canvas.parentElement;
    const logicalWidth = parent ? parent.clientWidth : 300;

    // 全セグメントの合計高さを計算
    let totalHeight = MARGIN_Y; // 上マージン
    for (const seg of segments) {
      totalHeight += calcSegmentHeight(seg.metrics.duration, scale);
    }
    totalHeight += SEGMENT_PADDING * (segments.length - 1);
    totalHeight += MARGIN_Y; // 下マージン

    // Canvas高さ上限
    if (totalHeight > MAX_CANVAS_HEIGHT) {
      totalHeight = MAX_CANVAS_HEIGHT;
    }

    this._logicalWidth = logicalWidth;
    this._logicalHeight = totalHeight;

    // 物理ピクセル
    this._canvas.width = logicalWidth * dpr;
    this._canvas.height = totalHeight * dpr;

    // CSS論理サイズ
    this._canvas.style.width = logicalWidth + 'px';
    this._canvas.style.height = totalHeight + 'px';
  }

  /**
   * canvasをクリア
   */
  _clear() {
    this._ctx.setTransform(1, 0, 0, 1, 0, 0);
    this._ctx.clearRect(0, 0, this._canvas.width, this._canvas.height);
  }

  /**
   * 各セグメントのY範囲・幅・中心Xを計算
   */
  _computeLayouts(segments, canvasWidth, maxWidth, scale = 'day') {
    const layouts = [];
    let y = MARGIN_Y;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const height = calcSegmentHeight(seg.metrics.duration, scale);
      const type = seg.metrics.type || 'normal';
      const config = TYPE_CONFIG[type] || TYPE_CONFIG.normal;

      // 川幅計算
      const densityScore = Math.max(0.1, Math.min(1.0, seg.metrics.totalChars / DENSITY_DIVISOR));
      const segmentWidth = (BASE_WIDTH + (maxWidth - BASE_WIDTH) * densityScore) * config.widthMultiplier;

      // 蛇行する中心X
      const centerX = canvasWidth / 2 + Math.sin(i * 0.8) * canvasWidth * 0.1;

      layouts.push({
        y,
        height,
        centerX,
        width: segmentWidth,
        type,
        opacity: config.opacity,
        service: seg.service || 'claude',
      });

      y += height + SEGMENT_PADDING;
    }

    return layouts;
  }

  /**
   * 1つのセグメントを描画
   */
  _drawSegment(segment, layout, index, canvasWidth) {
    const ctx = this._ctx;
    const { y, height, centerX, width, type, opacity } = layout;
    const halfW = width / 2;

    const color = SERVICE_COLORS[layout.service] || SERVICE_COLORS.claude;
    const fillColor = hexToRgba(color, opacity);

    // 左岸・右岸のベジェ曲線で川の形状を描画
    const topY = y;
    const bottomY = y + height;
    const midY = y + height / 2;

    // 左岸
    const leftTop = centerX - halfW;
    const leftBottom = centerX - halfW;
    // 右岸
    const rightTop = centerX + halfW;
    const rightBottom = centerX + halfW;

    // ベジェ曲線で有機的な形状
    const curveFactor = width * 0.15;

    ctx.beginPath();
    // 左岸（上→下）
    ctx.moveTo(leftTop, topY);
    ctx.bezierCurveTo(
      leftTop - curveFactor, midY - height * 0.1,
      leftBottom + curveFactor, midY + height * 0.1,
      leftBottom, bottomY
    );
    // 下端
    ctx.lineTo(rightBottom, bottomY);
    // 右岸（下→上）
    ctx.bezierCurveTo(
      rightBottom + curveFactor, midY + height * 0.1,
      rightTop - curveFactor, midY - height * 0.1,
      rightTop, topY
    );
    ctx.closePath();

    ctx.fillStyle = fillColor;
    ctx.fill();

    // 特殊効果
    if (type === 'rapid') {
      this._drawRapidEffect(centerX, topY, bottomY, halfW);
    } else if (type === 'deep') {
      this._drawDeepEffect(centerX, midY, halfW);
    }

    // 時刻ラベル
    const timeStr = formatTime(segment.startTime);
    ctx.fillStyle = '#999';
    ctx.font = '10px system-ui';
    ctx.fillText(timeStr, rightTop + 8, topY + 10);
  }

  /**
   * rapid（瀬）の波線効果
   */
  _drawRapidEffect(centerX, topY, bottomY, halfW) {
    const ctx = this._ctx;
    const waveWidth = halfW * 0.4;
    const stepY = 8;

    ctx.beginPath();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 1;

    let currentY = topY + 10;
    ctx.moveTo(centerX - waveWidth, currentY);

    while (currentY < bottomY - 10) {
      ctx.lineTo(centerX + waveWidth, currentY + stepY / 2);
      currentY += stepY;
      ctx.lineTo(centerX - waveWidth, currentY);
      currentY += stepY;
    }

    ctx.stroke();
  }

  /**
   * deep（淵）の同心円効果
   */
  _drawDeepEffect(centerX, midY, halfW) {
    const ctx = this._ctx;
    const radii = [halfW * 0.2, halfW * 0.35, halfW * 0.5];

    for (const r of radii) {
      ctx.beginPath();
      ctx.arc(centerX, midY, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  /**
   * セグメント間の接続部を描画
   */
  _drawConnection(prevLayout, nextLayout, canvasWidth) {
    const ctx = this._ctx;

    const prevBottomY = prevLayout.y + prevLayout.height;
    const nextTopY = nextLayout.y;
    const midConnY = (prevBottomY + nextTopY) / 2;

    const prevHalfW = prevLayout.width / 2;
    const nextHalfW = nextLayout.width / 2;

    const avgOpacity = (prevLayout.opacity + nextLayout.opacity) / 2 * 0.7;
    const color = hexToRgba(SERVICE_COLORS[prevLayout.service] || SERVICE_COLORS.claude, avgOpacity);

    // 左岸接続
    ctx.beginPath();
    ctx.moveTo(prevLayout.centerX - prevHalfW, prevBottomY);
    ctx.bezierCurveTo(
      prevLayout.centerX - prevHalfW, midConnY,
      nextLayout.centerX - nextHalfW, midConnY,
      nextLayout.centerX - nextHalfW, nextTopY
    );
    // 右岸接続
    ctx.lineTo(nextLayout.centerX + nextHalfW, nextTopY);
    ctx.bezierCurveTo(
      nextLayout.centerX + nextHalfW, midConnY,
      prevLayout.centerX + prevHalfW, midConnY,
      prevLayout.centerX + prevHalfW, prevBottomY
    );
    ctx.closePath();

    ctx.fillStyle = color;
    ctx.fill();
  }
}
