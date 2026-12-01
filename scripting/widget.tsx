// widget.tsx —— 桌面组件入口（极简白卡 + 右下角淡色 Muse 官方图标水印）
import { Widget, VStack, ZStack, Image, Script } from "scripting"
import {
  loadData, buildViewData, runURL, C, REFRESH_MINUTES,
  SmallView, MediumView, LargeView,
} from "./shared"

async function main() {
  const { json, cached } = await loadData()
  const d = buildViewData(json, cached)

  const family = Widget.family
  const isLarge = family === "systemLarge"
  const isMedium = family === "systemMedium"
  const width = Widget.displaySize?.width || (isLarge || isMedium ? 329 : 155)

  const view =
    isLarge ? <LargeView d={d} width={width} /> :
    isMedium ? <MediumView d={d} width={width} /> :
    <SmallView d={d} width={width} />

  const pad =
    isLarge ? { top: 16, bottom: 14, leading: 16, trailing: 16 } :
    isMedium ? { top: 14, bottom: 13, leading: 16, trailing: 16 } :
    { top: 13, bottom: 12, leading: 14, trailing: 14 }

  const wmSize = isLarge ? 148 : isMedium ? 112 : 96

  Widget.present(
    <ZStack
      alignment="bottomTrailing"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      widgetBackground={C.bg}
      widgetURL={runURL("menu")}
    >
      {/* 右下角淡色 Muse 官方 m 图标水印 */}
      <Image
        filePath={{
          light: `${Script.directory}/muse-wm-light.png`,
          dark: `${Script.directory}/muse-wm-dark.png`,
        }}
        resizable
        scaleToFit
        frame={{ width: wmSize, height: wmSize }}
        offset={{ x: 14, y: 12 }}
      />
      <VStack padding={pad}>{view}</VStack>
    </ZStack>,
    { policy: "after", date: new Date(Date.now() + REFRESH_MINUTES * 60 * 1000) }
  )
}

main()
