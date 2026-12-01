// index.tsx —— 在 App 里运行 / 从桌面组件点进来时执行：手填数值
import { Script, Widget } from "scripting"
import {
  cachedJson, buildViewData, getManual, setManualExtra, setManualUsed, clearManual, parseTokenInput,
} from "./shared"

function current() {
  return buildViewData(cachedJson(), true)
}

function refresh() {
  Widget.reloadAll()
}

async function askExtra() {
  const d = current()
  const input = await Dialog.prompt({
    title: "额外 tokens 剩余",
    message: `当前显示：${d.extra}${d.manualExtra ? "（手填）" : ""}\n直接写数字默认单位是「亿」，也可以写 1.5万、30B`,
    defaultValue: d.extra === "—" ? "" : d.extra,
    placeholder: "例如 300 或 300亿",
    selectAll: true,
    keyboardType: "default",
    confirmLabel: "保存",
    cancelLabel: "取消",
  } as any)
  if (input == null || input.trim() === "") return
  const v = parseTokenInput(input)
  if (!v) {
    await Dialog.alert({ title: "没看懂这个数", message: `「${input}」\n请写成 300、300亿、1.5万 或 30B 这样的格式` } as any)
    return askExtra()
  }
  setManualExtra(v)
  refresh()
}

async function askUsed() {
  const d = current()
  const input = await Dialog.prompt({
    title: "本周已用（%）",
    message: `当前：已用 ${d.used}%${d.manualUsed ? "（手填）" : ""}，填 0~100`,
    defaultValue: String(d.used),
    selectAll: true,
    keyboardType: "numberPad",
    confirmLabel: "保存",
    cancelLabel: "取消",
  } as any)
  if (input == null || input.trim() === "") return
  const n = Number(input.replace(/[%\s]/g, ""))
  if (!Number.isFinite(n) || n < 0 || n > 100) {
    await Dialog.alert({ title: "请填 0~100 之间的数字" } as any)
    return askUsed()
  }
  setManualUsed(Math.round(n))
  refresh()
}

async function menu() {
  const d = current()
  const m = getManual()
  const idx = await Dialog.actionSheet({
    title: "Muse 用量",
    message:
      `剩余 ${d.remaining}% · 额外 ${d.extra}` +
      (m ? "\n✎ 有手填值；自动数据一有变化就会自动换回" : ""),
    actions: [
      { label: "✎ 手填 额外 tokens" },
      { label: "✎ 手填 本周已用 %" },
      { label: "↺ 清除手填，恢复自动", destructive: true },
      { label: "预览 小组件" },
      { label: "预览 中组件" },
      { label: "预览 大组件" },
    ],
  })
  switch (idx) {
    case 0: return askExtra()
    case 1: return askUsed()
    case 2: clearManual(); refresh(); return
    case 3: return Widget.preview({ family: "systemSmall" })
    case 4: return Widget.preview({ family: "systemMedium" })
    case 5: return Widget.preview({ family: "systemLarge" })
  }
}

async function main() {
  const action = Script.queryParameters?.action
  if (action === "extra") await askExtra()
  else if (action === "used") await askUsed()
  else await menu()
  Script.exit()
}

main()
