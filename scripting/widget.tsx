// widget.tsx —— 桌面组件入口
import { Widget, VStack } from "scripting"
import {
  loadData, buildViewData, runURL, BG, REFRESH_MINUTES,
  SmallView, MediumView, LargeView,
} from "./shared"

async function main() {
  const { json, cached } = await loadData()
  const d = buildViewData(json, cached)

  const view =
    Widget.family === "systemLarge" ? <LargeView d={d} /> :
    Widget.family === "systemMedium" ? <MediumView d={d} /> :
    <SmallView d={d} />

  // 点组件空白处 → 打开手填菜单；中/大尺寸上「额外 tokens」「已用」卡片有直达输入链接
  Widget.present(
    <VStack
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      padding={{ vertical: 12, horizontal: 12 }}
      widgetBackground={BG}
      widgetURL={runURL("menu")}
    >
      {view}
    </VStack>,
    { policy: "after", date: new Date(Date.now() + REFRESH_MINUTES * 60 * 1000) }
  )
}

main()
