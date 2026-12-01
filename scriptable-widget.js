// ============================================================
// Muse 用量挂件（Scriptable）v4 — 环形进度 · 暖米白
// v4 改动：
//   · 圆环进度代替横条，中间大数字显示「本周剩余」
//   · 状态色：充足=鼠尾草绿 / 快用完=琥珀 / 用完=赤陶，圆环、圆点、图标统一跟随
//   · 柔和米色渐变底，数字用圆体
//   · 小 / 中 / 大三种尺寸各自排版；大尺寸带四宫格数据卡
//   · 在 App 里运行时，按 widgetParameter（small/medium/large）预览对应排版
//
// 数据源不变：只读 GitHub raw JSON
// https://raw.githubusercontent.com/xiadasy/muse-usage-widget/main/data/muse_usage.json
//
// 安装：Scriptable 里把旧脚本全文盖掉，命名 Muse 用量，
// 长按桌面 -> + -> Scriptable -> 选这个脚本，选尺寸。
// ============================================================

const DATA_URL = "https://raw.githubusercontent.com/xiadasy/muse-usage-widget/main/data/muse_usage.json";

const TIMEOUT_SECONDS = 15;
const CACHE_FILE = "muse-usage-cache.json";
const REFRESH_MINUTES = 15;

// ---------- 配色 ----------
const C = {
  bgTop: new Color("#fdf9f2"),
  bgBottom: new Color("#f4ead8"),
  title: new Color("#2a1f16"),
  label: new Color("#8f7f6b"),
  value: new Color("#2a1f16"),
  track: new Color("#eadfca"),
  footer: new Color("#b09c84"),
  card: new Color("#ffffff", 0.55),
};

// 状态色（圆环 / 状态点 / 图标）
function theme(remaining) {
  if (remaining <= 0) return { text: "已用完", hex: "#c4553f" };
  if (remaining <= 20) return { text: "快用完了", hex: "#d08a3c" };
  return { text: "充足", hex: "#6f8f5e" };
}

// ---------- 小工具 ----------
function num(v, d = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

function parseTime(s) {
  return String(s || "").match(/(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
}

function fmtResetDate(s) {
  // "2026-11-13T17:03:00+08:00" -> "11月13日 17:03"
  const m = parseTime(s);
  if (!m) return String(s || "—");
  return Number(m[2]) + "月" + Number(m[3]) + "日 " + m[4] + ":" + m[5];
}

function fmtUpdated(s) {
  // "2026-11-09T14:58:54+08:00" -> "11/9 14:58"
  const m = parseTime(s);
  if (!m) return "—";
  return Number(m[2]) + "/" + Number(m[3]) + " " + m[4] + ":" + m[5];
}

function fmtUpdatedShort(s) {
  const m = parseTime(s);
  return m ? m[4] + ":" + m[5] : "—";
}

function countdownText(s) {
  const t = new Date(s).getTime() - Date.now();
  if (!Number.isFinite(t)) return "—";
  if (t <= 0) return "已重置";
  const days = Math.floor(t / 86400000);
  const hours = Math.floor((t % 86400000) / 3600000);
  const mins = Math.floor((t % 3600000) / 60000);
  if (days > 0) return days + "天 " + hours + "小时";
  if (hours > 0) return hours + "小时 " + mins + "分";
  return mins + "分";
}

// "30B tokens left" -> "300亿"；"1.5M" -> "150万"；认不出的原样返回
function fmtTokens(label) {
  const s = String(label || "").replace(/\s*tokens?\s*left/i, "").trim();
  const m = s.match(/^([\d.,]+)\s*([KMBT]?)\b/i);
  if (!m) return s || "—";
  const unit = { "": 1, K: 1e3, M: 1e6, B: 1e9, T: 1e12 }[m[2].toUpperCase()];
  const n = parseFloat(m[1].replace(/,/g, "")) * unit;
  if (!Number.isFinite(n)) return s;
  const trim = (x) => String(Math.round(x * 10) / 10);
  if (n >= 1e8) return trim(n / 1e8) + "亿";
  if (n >= 1e4) return trim(n / 1e4) + "万";
  return trim(n);
}

function parseData(j) {
  const used = Math.max(0, Math.min(100, Math.round(num(j?.percent_used, 0))));
  const remaining = 100 - used;
  const extra = j?.additional_tokens || {};
  return {
    used,
    remaining,
    th: theme(remaining),
    countdown: countdownText(j?.resets_at),
    resetDate: fmtResetDate(j?.resets_at || j?.resets_at_text),
    extra: fmtTokens(extra.left_label),
    plan: j?.plan || "Free",
    updated: fmtUpdated(j?.updated_at),
    updatedShort: fmtUpdatedShort(j?.updated_at),
  };
}

// ---------- 缓存 ----------
function cachePath() {
  const fm = FileManager.local();
  return fm.joinPath(fm.libraryDirectory(), CACHE_FILE);
}

function readCache() {
  try {
    const fm = FileManager.local();
    const p = cachePath();
    return fm.fileExists(p) ? JSON.parse(fm.readString(p)) : null;
  } catch (e) {
    return null;
  }
}

function writeCache(j) {
  try {
    FileManager.local().writeString(cachePath(), JSON.stringify(j));
  } catch (e) {}
}

async function fetchData() {
  const req = new Request(DATA_URL + "?t=" + Date.now());
  req.timeoutInterval = TIMEOUT_SECONDS;
  req.headers = { Accept: "application/json", "Cache-Control": "no-store" };
  const j = await req.loadJSON();
  writeCache(j);
  return j;
}

// ---------- 绘制：圆环 ----------
// 用一串小圆点画进度弧，得到圆头、平滑的环
function ringImage(o) {
  const { size, lineWidth: lw, ratio, color, big, sub, bigSize, subSize } = o;
  const ctx = new DrawContext();
  ctx.size = new Size(size, size);
  ctx.opaque = false;
  ctx.respectScreenScale = true;

  const c = size / 2;
  const r = (size - lw) / 2;

  // 底轨
  ctx.setStrokeColor(C.track);
  ctx.setLineWidth(lw);
  ctx.strokeEllipse(new Rect(lw / 2, lw / 2, size - lw, size - lw));

  // 进度弧（从 12 点方向顺时针）
  const safe = Math.max(0, Math.min(1, ratio));
  if (safe > 0) {
    ctx.setFillColor(color);
    const sweep = 360 * safe;
    const steps = Math.max(2, Math.ceil(sweep * 2));
    for (let i = 0; i <= steps; i++) {
      const rad = ((sweep * i) / steps - 90) * (Math.PI / 180);
      const x = c + r * Math.cos(rad);
      const y = c + r * Math.sin(rad);
      ctx.fillEllipse(new Rect(x - lw / 2, y - lw / 2, lw, lw));
    }
  }

  // 中心文字
  const bigH = bigSize * 1.2;
  const subH = subSize * 1.4;
  const top = c - (bigH + subH) / 2;
  ctx.setTextAlignedCenter();
  ctx.setFont(Font.boldRoundedSystemFont(bigSize));
  ctx.setTextColor(C.title);
  ctx.drawTextInRect(big, new Rect(0, top, size, bigH));
  ctx.setFont(Font.mediumSystemFont(subSize));
  ctx.setTextColor(C.label);
  ctx.drawTextInRect(sub, new Rect(0, top + bigH, size, subH));

  return ctx.getImage();
}

// ---------- 组件 ----------
function baseWidget(pad) {
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [C.bgTop, C.bgBottom];
  g.locations = [0, 1];
  w.backgroundGradient = g;
  w.setPadding(...pad);
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60 * 1000);
  w.url = "scriptable:///run/" + encodeURIComponent(Script.name());
  return w;
}

function addSymbol(parent, name, size, color) {
  try {
    const sym = SFSymbol.named(name);
    sym.applyFont(Font.semiboldSystemFont(size));
    const img = parent.addImage(sym.image);
    img.imageSize = new Size(size, size);
    img.tintColor = color;
    return img;
  } catch (e) {
    return null;
  }
}

function addText(parent, str, font, color) {
  const t = parent.addText(String(str));
  t.font = font;
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.7;
  return t;
}

// 标题行：✦ Muse  ········  ● 状态
function header(parent, d, titleSize, showTitleWord = true) {
  const row = parent.addStack();
  row.layoutHorizontally();
  row.centerAlignContent();
  addSymbol(row, "sparkles", titleSize - 1, new Color(d.th.hex));
  row.addSpacer(4);
  addText(row, showTitleWord ? "Muse 用量" : "Muse", Font.boldSystemFont(titleSize), C.title);
  row.addSpacer();
  statusChip(row, d.th, titleSize - 4);
  return row;
}

function statusChip(parent, th, fontSize) {
  const chip = parent.addStack();
  chip.layoutHorizontally();
  chip.centerAlignContent();
  chip.backgroundColor = new Color(th.hex, 0.14);
  chip.cornerRadius = 9;
  chip.setPadding(2, 6, 2, 7);
  const dot = chip.addStack();
  dot.size = new Size(6, 6);
  dot.cornerRadius = 3;
  dot.backgroundColor = new Color(th.hex);
  chip.addSpacer(4);
  addText(chip, th.text, Font.semiboldSystemFont(fontSize), new Color(th.hex));
}

function infoRow(parent, symbol, label, value, accent, fontSize = 12) {
  const row = parent.addStack();
  row.layoutHorizontally();
  row.centerAlignContent();

  const iconBox = row.addStack();
  iconBox.size = new Size(fontSize + 8, fontSize + 8);
  iconBox.cornerRadius = (fontSize + 8) / 2.6;
  iconBox.backgroundColor = new Color(accent, 0.14);
  iconBox.centerAlignContent();
  addSymbol(iconBox, symbol, fontSize - 2, new Color(accent));

  row.addSpacer(7);
  addText(row, label, Font.systemFont(fontSize), C.label);
  row.addSpacer();
  addText(row, value, Font.semiboldRoundedSystemFont(fontSize), C.value);
  return row;
}

function footer(parent, d, isCached, fontSize) {
  const row = parent.addStack();
  row.layoutHorizontally();
  row.centerAlignContent();
  addSymbol(row, isCached ? "icloud.slash" : "arrow.clockwise", fontSize, C.footer);
  row.addSpacer(3);
  addText(
    row,
    d.plan + " · 更新于 " + d.updated + (isCached ? " · 离线缓存" : ""),
    Font.systemFont(fontSize),
    C.footer
  );
}

// ---------- 小尺寸 ----------
function buildSmall(j, isCached) {
  const d = parseData(j);
  const w = baseWidget([12, 14, 11, 14]);

  // 高度预算：155 - 23 = 132pt ≈ 标题16 + 环70 + 额外行15 + 底行13 + 间距
  header(w, d, 13, false);
  w.addSpacer();

  const mid = w.addStack();
  mid.layoutHorizontally();
  mid.addSpacer();
  const ring = mid.addImage(
    ringImage({
      size: 70, lineWidth: 7, ratio: d.remaining / 100, color: new Color(d.th.hex),
      big: d.remaining + "%", sub: "本周剩余", bigSize: 19, subSize: 8,
    })
  );
  ring.imageSize = new Size(70, 70);
  mid.addSpacer();

  w.addSpacer();

  // 额外 tokens 行
  const ex = w.addStack();
  ex.layoutHorizontally();
  ex.centerAlignContent();
  ex.backgroundColor = new Color(d.th.hex, 0.12);
  ex.cornerRadius = 7;
  ex.setPadding(3, 7, 3, 7);
  addSymbol(ex, "gift.fill", 10, new Color(d.th.hex));
  ex.addSpacer(4);
  addText(ex, "额外 tokens", Font.systemFont(10), C.label);
  ex.addSpacer();
  addText(ex, d.extra, Font.boldRoundedSystemFont(12), C.value);

  w.addSpacer(5);

  const bottom = w.addStack();
  bottom.layoutHorizontally();
  bottom.centerAlignContent();
  addSymbol(bottom, "hourglass", 10, new Color(d.th.hex));
  bottom.addSpacer(3);
  addText(bottom, d.countdown, Font.semiboldRoundedSystemFont(11), C.value);
  bottom.addSpacer();
  addSymbol(bottom, isCached ? "icloud.slash" : "arrow.clockwise", 9, C.footer);
  bottom.addSpacer(2);
  addText(bottom, d.updatedShort, Font.systemFont(10), C.footer);

  return w;
}

// ---------- 中尺寸 ----------
function buildMedium(j, isCached) {
  const d = parseData(j);
  const w = baseWidget([14, 16, 12, 16]);

  const body = w.addStack();
  body.layoutHorizontally();
  body.centerAlignContent();

  const ringSize = 112;
  const ring = body.addImage(
    ringImage({
      size: ringSize, lineWidth: 10, ratio: d.remaining / 100, color: new Color(d.th.hex),
      big: d.remaining + "%", sub: "本周剩余", bigSize: 28, subSize: 11,
    })
  );
  ring.imageSize = new Size(ringSize, ringSize);

  body.addSpacer(16);

  const right = body.addStack();
  right.layoutVertically();

  header(right, d, 15);
  right.addSpacer(10);
  infoRow(right, "hourglass", "距重置", d.countdown, d.th.hex);
  right.addSpacer(6);
  infoRow(right, "calendar", "重置于", d.resetDate, d.th.hex);
  right.addSpacer(6);
  infoRow(right, "gift.fill", "额外 tokens", d.extra, d.th.hex);
  right.addSpacer(9);
  footer(right, d, isCached, 9);

  return w;
}

// ---------- 大尺寸 ----------
function statCard(parent, label, value, symbol, accent, width) {
  const card = parent.addStack();
  card.layoutVertically();
  card.size = new Size(width, 0);
  card.backgroundColor = C.card;
  card.cornerRadius = 14;
  card.setPadding(10, 12, 10, 12);

  const top = card.addStack();
  top.layoutHorizontally();
  top.centerAlignContent();
  addSymbol(top, symbol, 11, new Color(accent));
  top.addSpacer(4);
  addText(top, label, Font.systemFont(11), C.label);
  top.addSpacer();

  card.addSpacer(4);
  addText(card, value, Font.boldRoundedSystemFont(19), C.value);
}

function buildLarge(j, isCached) {
  const d = parseData(j);
  const w = baseWidget([16, 16, 14, 16]);

  header(w, d, 17);
  w.addSpacer();

  const mid = w.addStack();
  mid.layoutHorizontally();
  mid.addSpacer();
  const ringSize = 140;
  const ring = mid.addImage(
    ringImage({
      size: ringSize, lineWidth: 13, ratio: d.remaining / 100, color: new Color(d.th.hex),
      big: d.remaining + "%", sub: "本周剩余", bigSize: 36, subSize: 13,
    })
  );
  ring.imageSize = new Size(ringSize, ringSize);
  mid.addSpacer();

  w.addSpacer();

  const cardW = 142;
  const r1 = w.addStack();
  r1.layoutHorizontally();
  statCard(r1, "已用", d.used + "%", "chart.pie.fill", d.th.hex, cardW);
  r1.addSpacer();
  statCard(r1, "距重置", d.countdown, "hourglass", d.th.hex, cardW);

  w.addSpacer(10);

  const r2 = w.addStack();
  r2.layoutHorizontally();
  statCard(r2, "重置于", d.resetDate, "calendar", d.th.hex, cardW);
  r2.addSpacer();
  statCard(r2, "额外 tokens", d.extra, "gift.fill", d.th.hex, cardW);

  w.addSpacer(12);
  footer(w, d, isCached, 10);

  return w;
}

// ---------- 错误 ----------
function errorWidget(msg) {
  const w = baseWidget([14, 16, 14, 16]);
  const row = w.addStack();
  row.centerAlignContent();
  addSymbol(row, "exclamationmark.triangle.fill", 14, new Color("#c4553f"));
  row.addSpacer(5);
  addText(row, "Muse 用量", Font.boldSystemFont(15), C.title);
  w.addSpacer(8);
  const m = w.addText(String(msg || "请求失败").slice(0, 160));
  m.font = Font.systemFont(11);
  m.textColor = C.label;
  w.addSpacer();
  const tip = w.addText("检查 DATA_URL 是否为 raw.githubusercontent.com 链接");
  tip.font = Font.systemFont(9);
  tip.textColor = C.footer;
  return w;
}

// ---------- 入口 ----------
function build(j, isCached, family) {
  if (family === "large") return buildLarge(j, isCached);
  if (family === "medium") return buildMedium(j, isCached);
  return buildSmall(j, isCached);
}

async function main() {
  const family = config.widgetFamily || args.widgetParameter || "small";
  let widget;
  try {
    if (!DATA_URL.includes("raw.githubusercontent.com")) {
      throw new Error("DATA_URL 还没改成你的 GitHub raw 地址");
    }
    widget = build(await fetchData(), false, family);
  } catch (e) {
    const cached = readCache();
    widget = cached ? build(cached, true, family) : errorWidget(e.message || String(e));
  }

  if (config.runsInWidget) {
    Script.setWidget(widget);
  } else if (family === "large") {
    await widget.presentLarge();
  } else if (family === "medium") {
    await widget.presentMedium();
  } else {
    await widget.presentSmall();
  }
  Script.complete();
}

await main();
