---
'@use-voltra/core': minor
'@use-voltra/ios-client': minor
'@use-voltra/android-client': patch
'voltra': minor
---

Dynamic Widgets now receive `env.isPreview`, which is `true` only when iOS draws the widget for the widget gallery. A widget can use it to show sample content in the gallery without that content also appearing on a placed widget that hasn't loaded its data yet. It is always `false` on Android, and it is not part of `env.configuration`, so it is never sent to a widget server.
