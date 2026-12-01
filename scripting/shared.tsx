// ============================================================
// Muse 用量 · Scripting 版 v2.1（SylvanRoe 极简白卡 + Muse 图标水印）
// · 纯白卡片（深色自动切深灰）+ 右下角淡色 Muse 图标水印
// · Meta Muse 蓝胶囊徽章（内嵌官方 m 图标）
// · 统一 iOS 进度条配色：绿(>50%) / 橙(21~50%) / 红(1~20%) / 灰(0%)
// · 支持点按手填「额外额度」「本周已用 %」，自动数据变化后自动恢复
// ============================================================
import {
  VStack, HStack, ZStack, Text, Image, Spacer,
  Capsule, RoundedRectangle, Link, Script,
} from "scripting"

export const DATA_URL =
  "https://raw.githubusercontent.com/xiadasy/muse-usage-widget/main/data/muse_usage.json"
const CACHE_KEY = "muse_cache"
const MANUAL_KEY = "muse_manual"
export const REFRESH_MINUTES = 15

// ---------- 统一配色（浅色 / 深色自动适配） ----------
export const C = {
  bg: { light: "#ffffff", dark: "#1c1c1e" } as any,
  card: { light: "#f5f5f7", dark: "#2c2c2e" } as any,
  badgeBg: "#0068e6", // Meta Muse 品牌蓝
  badgeFg: "#ffffff",
  title: { light: "#111111", dark: "#ffffff" } as any,
  label: { light: "#8e8e93", dark: "#98989d" } as any,
  value: { light: "#111111", dark: "#ffffff" } as any,
  track: { light: "#e5e5ea", dark: "#38383a" } as any,
}

export function barColor(remaining: number) {
  if (remaining <= 0) return "#8e8e93"
  if (remaining <= 20) return "#ff3b30" // iOS 红
  if (remaining <= 50) return "#ff9500" // iOS 橙
  return "#34c759" // iOS 绿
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

export function fmtTokens(label: any) {
  const s = String(label || "").replace(/\s*tokens?\s*left/i, "").trim()
  const m = s.match(/^([\d.,]+)\s*([KMBT万亿]?)/i)
  if (!m) return s || "—"
  const n = parseFloat(m[1].replace(/,/g, "")) * UNIT[m[2].toUpperCase()]
  return Number.isFinite(n) ? fmtCount(n) : s
}

export function parseTokenInput(input: string): string | null {
  const s = input.replace(/\s|tokens?/gi, "")
  const m = s.match(/^([\d.,]+)([KMBT万亿]?)$/i)
  if (!m) return null
  const unit = m[2] ? UNIT[m[2].toUpperCase()] : 1e8
  const n = parseFloat(m[1].replace(/,/g, "")) * unit
  return Number.isFinite(n) && n >= 0 ? fmtCount(n) : null
}

// ---------- 数据 ----------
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
  const plan = String(j.plan || "Pro").trim()
  return {
    used,
    remaining,
    color: barColor(remaining),
    countdown: countdownText(j.resets_at),
    resetDate: fmtResetDate(j.resets_at || j.resets_at_text),
    extra: manualExtra ? m!.extra! : fmtTokens(j.additional_tokens?.left_label),
    manualExtra,
    manualUsed,
    plan,
    badgeText: plan && plan.toLowerCase() !== "free" ? `MUSE ${plan.toUpperCase()}` : "MUSE",
    updated: fmtUpdated(j.updated_at),
    updatedShort: fmtHM(j.updated_at),
    cached,
  }
}

export function runURL(action: string) {
  return Script.createRunSingleURLScheme(Script.name, { action })
}

// ============================================================
// 组件
// ============================================================
function BrandBadge({ text, size = 10 }: { text: string; size?: number }) {
  const iconSize = size + 2
  return (
    <HStack
      spacing={4}
      padding={{ vertical: 3.5, leading: 7, trailing: 8 }}
      background={<Capsule fill={C.badgeBg} />}
    >
      <Image
        filePath={`${Script.directory}/muse-badge.png`}
        resizable
        scaleToFit
        frame={{ width: iconSize, height: iconSize }}
      />
      <Text font={size} fontWeight="bold" foregroundStyle={C.badgeFg} lineLimit={1}>
        {text}
      </Text>
    </HStack>
  )
}

function ProgressBar(p: { ratio: number; color: string; width: number; height?: number }) {
  const h = p.height ?? 6
  const safe = Math.max(0, Math.min(1, p.ratio))
  const fillW = safe > 0 ? Math.max(h, p.width * safe) : 0
  return (
    <ZStack alignment="leading" frame={{ width: p.width, height: h }}>
      <Capsule fill={C.track} frame={{ width: p.width, height: h }} />
      {fillW > 0 ? <Capsule fill={p.color} frame={{ width: fillW, height: h }} /> : null}
    </ZStack>
  )
}

function KVRow(p: { label: string; value: string; muted?: boolean; bold?: boolean; edit?: boolean; size?: number }) {
  const fs = p.size ?? 10.5
  return (
    <HStack spacing={3}>
      <Text font={fs} foregroundStyle={C.label} lineLimit={1}>
        {p.label}
      </Text>
      <Spacer />
      <Text
        font={fs}
        fontWeight={p.bold ? "bold" : p.muted ? "regular" : "semibold"}
        foregroundStyle={p.muted ? C.label : C.value}
        lineLimit={1}
        minScaleFactor={0.75}
      >
        {p.value}
      </Text>
      {p.edit ? <Image systemName="pencil" font={fs - 2} foregroundStyle={C.label} /> : null}
    </HStack>
  )
}

// ---------- 小尺寸（对齐 SUPERGROK / PLUS 卡片） ----------
export function SmallView({ d, width }: { d: ViewData; width: number }) {
  const barW = Math.max(96, width - 28)
  return (
    <VStack spacing={0} alignment="leading" frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}>
      <BrandBadge text={d.badgeText} size={10} />

      <Spacer minLength={6} />

      <Text font={12} fontWeight="bold" foregroundStyle={C.title}>
        每周
      </Text>

      <HStack alignment="bottom" spacing={4} padding={{ top: 1 }}>
        <Text font={28} fontWeight="bold" foregroundStyle={C.title} lineLimit={1} minScaleFactor={0.7}>
          {`${d.remaining}%`}
        </Text>
        <Spacer />
        <Text font={11} foregroundStyle={C.label} padding={{ bottom: 4 }}>
          {d.manualUsed ? "剩余 ✎" : "剩余"}
        </Text>
      </HStack>

      <VStack padding={{ top: 4 }}>
        <ProgressBar ratio={d.remaining / 100} color={d.color} width={barW} height={6} />
      </VStack>

      <Spacer minLength={6} />

      <VStack spacing={3}>
        <KVRow label="额外额度" value={d.extra} bold={true} edit={d.manualExtra} size={10.5} />
        <KVRow label="重置时间" value={d.countdown} size={10} />
        <KVRow label="刷新时间" value={`${d.updatedShort} ${d.cached ? "缓存" : "刷新"}`} muted={true} size={10} />
      </VStack>
    </VStack>
  )
}

// ---------- 中尺寸（对齐 GOOGLE AI PRO 卡片） ----------
export function MediumView({ d, width }: { d: ViewData; width: number }) {
  const barW = Math.max(240, width - 32)
  return (
    <VStack spacing={0} alignment="leading" frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}>
      <HStack>
        <BrandBadge text={d.badgeText} size={11} />
        <Spacer />
        <Text font={11} foregroundStyle={C.label}>
          {`${d.updatedShort} ${d.cached ? "缓存" : "刷新"}`}
        </Text>
      </HStack>

      <Spacer minLength={8} />

      <HStack alignment="bottom">
        <Text font={13} fontWeight="bold" foregroundStyle={C.title}>
          {d.manualUsed ? "Muse 每周 ✎" : "Muse 每周"}
        </Text>
        <Spacer />
        <Text font={11} foregroundStyle={C.label} padding={{ trailing: 6 }}>
          {`${d.countdown}后重置`}
        </Text>
        <Text font={15} fontWeight="bold" foregroundStyle={C.title}>
          {`${d.remaining}%`}
        </Text>
      </HStack>
      <VStack padding={{ top: 5 }}>
        <ProgressBar ratio={d.remaining / 100} color={d.color} width={barW} height={6} />
      </VStack>

      <Spacer minLength={10} />

      <Link url={runURL("extra")}>
        <HStack alignment="center">
          <Text font={13} fontWeight="bold" foregroundStyle={C.title}>
            额外额度
          </Text>
          <Spacer />
          <Text font={11} foregroundStyle={C.label} padding={{ trailing: 4 }}>
            {d.manualExtra ? "已手填" : "点按手填"}
          </Text>
          <Text font={15} fontWeight="bold" foregroundStyle={C.title}>
            {d.extra}
          </Text>
          <Image systemName="pencil" font={10} foregroundStyle={C.label} padding={{ leading: 3 }} />
        </HStack>
      </Link>

      <Spacer minLength={6} />

      <KVRow label="重置日期" value={d.resetDate} size={11} />
    </VStack>
  )
}

// ---------- 大尺寸 ----------
function StatCard(p: { label: string; value: string; edit?: boolean }) {
  return (
    <VStack
      spacing={4}
      alignment="leading"
      padding={{ vertical: 10, horizontal: 12 }}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      background={<RoundedRectangle fill={C.card} cornerRadius={12} />}
    >
      <HStack>
        <Text font={11} foregroundStyle={C.label}>{p.label}</Text>
        <Spacer />
        {p.edit ? <Image systemName="pencil" font={10} foregroundStyle={C.label} /> : null}
      </HStack>
      <Text font={20} fontWeight="bold" foregroundStyle={C.title} lineLimit={1} minScaleFactor={0.65}>
        {p.value}
      </Text>
    </VStack>
  )
}

export function LargeView({ d, width }: { d: ViewData; width: number }) {
  const barW = Math.max(240, width - 32)
  return (
    <VStack spacing={0} alignment="leading" frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}>
      <HStack>
        <BrandBadge text={d.badgeText} size={12} />
        <Spacer />
        <Text font={11} foregroundStyle={C.label}>
          {`${d.updatedShort} ${d.cached ? "缓存" : "刷新"}`}
        </Text>
      </HStack>

      <Spacer minLength={14} />

      <Text font={13} fontWeight="bold" foregroundStyle={C.title}>
        每周剩余
      </Text>
      <HStack alignment="bottom" padding={{ top: 2 }}>
        <Text font={42} fontWeight="bold" foregroundStyle={C.title} lineLimit={1}>
          {`${d.remaining}%`}
        </Text>
        <Spacer />
        <Text font={12} foregroundStyle={C.label} padding={{ bottom: 8 }}>
          {`已用 ${d.used}%${d.manualUsed ? " ✎" : ""}`}
        </Text>
      </HStack>
      <VStack padding={{ top: 6 }}>
        <ProgressBar ratio={d.remaining / 100} color={d.color} width={barW} height={8} />
      </VStack>

      <Spacer minLength={16} />

      <VStack spacing={10}>
        <HStack spacing={10}>
          <Link url={runURL("extra")} frame={{ maxWidth: "infinity" }}>
            <StatCard label="额外额度" value={d.extra} edit={true} />
          </Link>
          <Link url={runURL("used")} frame={{ maxWidth: "infinity" }}>
            <StatCard label="本周已用" value={`${d.used}%`} edit={true} />
          </Link>
        </HStack>
        <HStack spacing={10}>
          <StatCard label="距离重置" value={d.countdown} />
          <StatCard label="重置时间" value={d.resetDate} />
        </HStack>
      </VStack>

      <Spacer minLength={10} />

      <KVRow label="更新于" value={`${d.updated}${d.cached ? " · 离线缓存" : ""}`} muted={true} size={11} />
    </VStack>
  )
}
