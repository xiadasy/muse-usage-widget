// ============================================================
// Muse 用量 · Scripting 版 —— 公共逻辑 + 组件
// 数据源：GitHub raw JSON；可在 App 里手填「额外 tokens」「本周已用 %」覆盖
// 手填值会一直生效，直到 JSON 里对应字段的值发生变化（说明自动数据恢复了）
// ============================================================
import { VStack, HStack, ZStack, Text, Image, Spacer, Circle, Link, Script } from "scripting"

export const DATA_URL =
  "https://raw.githubusercontent.com/xiadasy/muse-usage-widget/main/data/muse_usage.json"
const CACHE_KEY = "muse_cache"
const MANUAL_KEY = "muse_manual"
export const REFRESH_MINUTES = 15

// ---------- 配色 ----------
export const C = {
  bgTop: "#fdf9f2",
  bgBottom: "#f4ead8",
  title: "#2a1f16",
  label: "#8f7f6b",
  value: "#2a1f16",
  track: "#eadfca",
  footer: "#b09c84",
  card: "rgba(255,255,255,0.55)",
}

export const BG = {
  gradient: [
    { color: C.bgTop, location: 0 },
    { color: C.bgBottom, location: 1 },
  ],
  startPoint: { x: 0, y: 0 },
  endPoint: { x: 0, y: 1 },
} as any

function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`
}

export function theme(remaining: number) {
  if (remaining <= 0) return { text: "已用完", hex: "#c4553f" }
  if (remaining <= 20) return { text: "快用完了", hex: "#d08a3c" }
  return { text: "充足", hex: "#6f8f5e" }
}

// ---------- 格式化 ----------
function num(v: any, d = 0) {
  const n = Number(v)
  return Number.isFinite(n) ? n : d
}
function parseTime(s: any) {
  return String(s || "").match(/(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/)
}
function fmtResetDate(s: any) {
  const m = parseTime(s)
  return m ? `${Number(m[2])}月${Number(m[3])}日 ${m[4]}:${m[5]}` : String(s || "—")
}
function fmtUpdated(s: any) {
  const m = parseTime(s)
  return m ? `${Number(m[2])}/${Number(m[3])} ${m[4]}:${m[5]}` : "—"
}
function fmtHM(s: any) {
  const m = parseTime(s)
  return m ? `${m[4]}:${m[5]}` : "—"
}
function countdownText(s: any) {
  const t = new Date(s).getTime() - Date.now()
  if (!Number.isFinite(t)) return "—"
  if (t <= 0) return "已重置"
  const d = Math.floor(t / 86400000)
  const h = Math.floor((t % 86400000) / 3600000)
  const mi = Math.floor((t % 3600000) / 60000)
  if (d > 0) return `${d}天 ${h}小时`
  if (h > 0) return `${h}小时 ${mi}分`
  return `${mi}分`
}

function fmtCount(n: number) {
  const t = (x: number) => String(Math.round(x * 10) / 10)
  if (n >= 1e8) return t(n / 1e8) + "亿"
  if (n >= 1e4) return t(n / 1e4) + "万"
  return t(n)
}

const UNIT: Record<string, number> = {
  "": 1, K: 1e3, M: 1e6, B: 1e9, T: 1e12, "万": 1e4, "亿": 1e8,
}

// "30B tokens left" -> "300亿"
export function fmtTokens(label: any) {
  const s = String(label || "").replace(/\s*tokens?\s*left/i, "").trim()
  const m = s.match(/^([\d.,]+)\s*([KMBT万亿]?)/i)
  if (!m) return s || "—"
  const n = parseFloat(m[1].replace(/,/g, "")) * UNIT[m[2].toUpperCase()]
  return Number.isFinite(n) ? fmtCount(n) : s
}

// 手填：「300」默认按亿；也认「300亿」「1.5万」「30B」
export function parseTokenInput(input: string): string | null {
  const s = input.replace(/\s|tokens?/gi, "")
  const m = s.match(/^([\d.,]+)([KMBT万亿]?)$/i)
  if (!m) return null
  const unit = m[2] ? UNIT[m[2].toUpperCase()] : 1e8
  const n = parseFloat(m[1].replace(/,/g, "")) * unit
  return Number.isFinite(n) && n >= 0 ? fmtCount(n) : null
}

// ---------- 数据 ----------
// 手填值记录「填的时候自动数据是多少」(base)。
// 只要自动数据还是那个值（没刷新/卡住了）→ 显示手填；自动数据一变 → 自动换回自动值。
export type Manual = {
  extra?: string
  extraBase?: string
  used?: number
  usedBase?: number
}

const rawExtra = (j: any) => String(j?.additional_tokens?.left_label ?? "")
const rawUsed = (j: any) => num(j?.percent_used, -1)

export function getManual(): Manual | null {
  return Storage.get<Manual>(MANUAL_KEY)
}
export function setManualExtra(v: string) {
  const cur = getManual() || {}
  Storage.set(MANUAL_KEY, { ...cur, extra: v, extraBase: rawExtra(cachedJson()) })
}
export function setManualUsed(n: number) {
  const cur = getManual() || {}
  Storage.set(MANUAL_KEY, { ...cur, used: n, usedBase: rawUsed(cachedJson()) })
}
export function clearManual() {
  Storage.remove(MANUAL_KEY)
}

export function cachedJson(): any {
  return Storage.get<any>(CACHE_KEY)
}

export async function loadData(): Promise<{ json: any; cached: boolean }> {
  try {
    const res = await fetch(DATA_URL + "?t=" + Date.now(), {
      timeout: 15,
      headers: { Accept: "application/json", "Cache-Control": "no-store" },
    })
    if (!res.ok) throw new Error("HTTP " + res.status)
    const json = await res.json()
    Storage.set(CACHE_KEY, json)
    return { json, cached: false }
  } catch (e) {
    return { json: Storage.get<any>(CACHE_KEY), cached: true }
  }
}

export type ViewData = ReturnType<typeof buildViewData>

export function buildViewData(json: any, cached: boolean) {
  const j = json || {}
  const m = getManual()
  const manualUsed = !!m && m.used != null && m.usedBase === rawUsed(j)
  const manualExtra = !!m && !!m.extra && m.extraBase === rawExtra(j)

  const used = Math.max(0, Math.min(100, Math.round(manualUsed ? m!.used! : num(j.percent_used, 0))))
  const remaining = 100 - used
  return {
    used,
    remaining,
    th: theme(remaining),
    countdown: countdownText(j.resets_at),
    resetDate: fmtResetDate(j.resets_at || j.resets_at_text),
    extra: manualExtra ? m!.extra! : fmtTokens(j.additional_tokens?.left_label),
    manualExtra,
    manualUsed,
    plan: j.plan || "Free",
    updated: fmtUpdated(j.updated_at),
    updatedShort: fmtHM(j.updated_at),
    cached,
    empty: !json,
  }
}

// ---------- 跳转链接 ----------
export function runURL(action: string) {
  return Script.createRunSingleURLScheme(Script.name, { action })
}

// ============================================================
// 组件
// ============================================================
function Ring(p: { size: number; line: number; d: ViewData; big: number; sub: number }) {
  const { size, line, d } = p
  return (
    <ZStack frame={{ width: size, height: size }}>
      <Circle stroke={{ shapeStyle: C.track, strokeStyle: { lineWidth: line } }} />
      {d.remaining > 0 ? (
        <Circle
          trim={{ from: 0, to: d.remaining / 100 }}
          stroke={{ shapeStyle: d.th.hex, strokeStyle: { lineWidth: line, lineCap: "round" } }}
          rotationEffect={-90}
        />
      ) : null}
      <VStack spacing={0}>
        <HStack spacing={1}>
          <Text font={p.big} fontWeight="bold" fontDesign="rounded" foregroundStyle={C.title}>
            {String(d.remaining)}
          </Text>
          <Text font={p.big * 0.55} fontWeight="bold" fontDesign="rounded" foregroundStyle={C.title}>
            %
          </Text>
        </HStack>
        <Text font={p.sub} fontWeight="medium" foregroundStyle={C.label}>
          {d.manualUsed ? "剩余 ✎" : "本周剩余"}
        </Text>
      </VStack>
    </ZStack>
  )
}

function StatusChip({ d, size }: { d: ViewData; size: number }) {
  return (
    <HStack
      spacing={4}
      padding={{ vertical: 2, leading: 6, trailing: 7 }}
      background={{ style: hexA(d.th.hex, 0.14), shape: { type: "capsule" } } as any}
    >
      <Circle fill={d.th.hex} frame={{ width: 6, height: 6 }} />
      <Text font={size} fontWeight="semibold" foregroundStyle={d.th.hex} lineLimit={1}>
        {d.th.text}
      </Text>
    </HStack>
  )
}

function Header({ d, size, full }: { d: ViewData; size: number; full: boolean }) {
  return (
    <HStack spacing={4}>
      <Image systemName="sparkles" font={size - 1} fontWeight="semibold" foregroundStyle={d.th.hex} />
      <Text font={size} fontWeight="bold" foregroundStyle={C.title} lineLimit={1}>
        {full ? "Muse 用量" : "Muse"}
      </Text>
      <Spacer />
      <StatusChip d={d} size={size - 4} />
    </HStack>
  )
}

function InfoRow(p: { icon: string; label: string; value: string; hex: string; edit?: boolean }) {
  const box = 20
  return (
    <HStack spacing={7}>
      <ZStack
        frame={{ width: box, height: box }}
        background={{ style: hexA(p.hex, 0.14), shape: { type: "rect", cornerRadius: 7 } } as any}
      >
        <Image systemName={p.icon} font={10} fontWeight="semibold" foregroundStyle={p.hex} />
      </ZStack>
      <Text font={12} foregroundStyle={C.label} lineLimit={1}>{p.label}</Text>
      <Spacer />
      <Text font={12} fontWeight="semibold" fontDesign="rounded" foregroundStyle={C.value} lineLimit={1} minScaleFactor={0.7}>
        {p.value}
      </Text>
      {p.edit ? <Image systemName="pencil" font={9} foregroundStyle={C.footer} /> : null}
    </HStack>
  )
}

function Footer({ d, size }: { d: ViewData; size: number }) {
  return (
    <HStack spacing={3}>
      <Image systemName={d.cached ? "icloud.slash" : "arrow.clockwise"} font={size} foregroundStyle={C.footer} />
      <Text font={size} foregroundStyle={C.footer} lineLimit={1} minScaleFactor={0.8}>
        {`${d.plan} · 更新于 ${d.updated}${d.cached ? " · 离线缓存" : ""}`}
      </Text>
    </HStack>
  )
}

// 额外 tokens 胶囊行（小组件用）
function ExtraPill({ d }: { d: ViewData }) {
  return (
    <HStack
      spacing={4}
      padding={{ vertical: 2, horizontal: 7 }}
      background={{ style: hexA(d.th.hex, 0.12), shape: { type: "rect", cornerRadius: 7 } } as any}
    >
      <Image systemName="gift.fill" font={10} foregroundStyle={d.th.hex} />
      <Text font={10} foregroundStyle={C.label} lineLimit={1}>额外</Text>
      <Spacer />
      <Text font={12} fontWeight="bold" fontDesign="rounded" foregroundStyle={C.value} lineLimit={1} minScaleFactor={0.7}>
        {d.extra}
      </Text>
      {d.manualExtra ? <Image systemName="pencil" font={8} foregroundStyle={C.footer} /> : null}
    </HStack>
  )
}

// ---------- 小 ----------
export function SmallView({ d }: { d: ViewData }) {
  return (
    <VStack spacing={6} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <Header d={d} size={13} full={false} />
      <Spacer />
      <Ring size={54} line={6} d={d} big={17} sub={8} />
      <Spacer />
      <ExtraPill d={d} />
      <HStack spacing={2} padding={{ top: 2 }}>
        <Image systemName="hourglass" font={9} foregroundStyle={d.th.hex} />
        <Text font={10} fontWeight="semibold" fontDesign="rounded" foregroundStyle={C.value} lineLimit={1} minScaleFactor={0.8}>
          {d.countdown}
        </Text>
        <Spacer />
        <Image systemName={d.cached ? "icloud.slash" : "arrow.clockwise"} font={8} foregroundStyle={C.footer} />
        <Text font={9} foregroundStyle={C.footer} lineLimit={1}>{d.updatedShort}</Text>
      </HStack>
    </VStack>
  )
}

// ---------- 中 ----------
export function MediumView({ d }: { d: ViewData }) {
  return (
    <HStack spacing={16} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <Ring size={104} line={10} d={d} big={26} sub={10} />
      <VStack spacing={6} alignment="leading">
        <Header d={d} size={15} full={true} />
        <Spacer />
        <InfoRow icon="hourglass" label="距重置" value={d.countdown} hex={d.th.hex} />
        <InfoRow icon="calendar" label="重置于" value={d.resetDate} hex={d.th.hex} />
        <Link url={runURL("extra")}>
          <InfoRow icon="gift.fill" label="额外 tokens" value={d.extra} hex={d.th.hex} edit={true} />
        </Link>
        <Spacer />
        <Footer d={d} size={9} />
      </VStack>
    </HStack>
  )
}

// ---------- 大 ----------
function StatCard(p: { label: string; value: string; icon: string; hex: string; edit?: boolean }) {
  return (
    <VStack
      spacing={4}
      alignment="leading"
      padding={{ vertical: 10, horizontal: 12 }}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      background={{ style: C.card, shape: { type: "rect", cornerRadius: 14 } } as any}
    >
      <HStack spacing={4}>
        <Image systemName={p.icon} font={11} foregroundStyle={p.hex} />
        <Text font={11} foregroundStyle={C.label}>{p.label}</Text>
        <Spacer />
        {p.edit ? <Image systemName="pencil" font={10} foregroundStyle={C.footer} /> : null}
      </HStack>
      <Text font={19} fontWeight="bold" fontDesign="rounded" foregroundStyle={C.value} lineLimit={1} minScaleFactor={0.6}>
        {p.value}
      </Text>
    </VStack>
  )
}

export function LargeView({ d }: { d: ViewData }) {
  return (
    <VStack spacing={10} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <Header d={d} size={17} full={true} />
      <Spacer />
      <Ring size={136} line={13} d={d} big={34} sub={12} />
      <Spacer />
      <HStack spacing={10}>
        <Link url={runURL("used")} frame={{ maxWidth: "infinity" }}>
          <StatCard label="已用" value={d.used + "%"} icon="chart.pie.fill" hex={d.th.hex} edit={true} />
        </Link>
        <StatCard label="距重置" value={d.countdown} icon="hourglass" hex={d.th.hex} />
      </HStack>
      <HStack spacing={10}>
        <StatCard label="重置于" value={d.resetDate} icon="calendar" hex={d.th.hex} />
        <Link url={runURL("extra")} frame={{ maxWidth: "infinity" }}>
          <StatCard label="额外 tokens" value={d.extra} icon="gift.fill" hex={d.th.hex} edit={true} />
        </Link>
      </HStack>
      <Footer d={d} size={10} />
    </VStack>
  )
}
