---
'@use-voltra/ios-client': minor
---

iOS colors accept CSS `light-dark(<light>, <dark>)`, where each side is any color Voltra already parses. SwiftUI picks the light or dark color when it draws, so one payload follows the system appearance without a re-render. This covers WidgetKit's Dynamic Widget placeholder, which is rendered at prebuild in light mode, server-rendered widgets, and Live Activities whose `colorScheme` is unreliable on iOS 26. It works anywhere a color string does: text, backgrounds, borders, symbols, charts and gradient stops.
