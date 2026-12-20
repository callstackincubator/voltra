---
'@use-voltra/android-client': minor
'@use-voltra/android': minor
---

Add `VoltraAndroid.Timer` for Android widgets: a countdown or stopwatch that keeps ticking between
widget updates, with the same `startAtMs`, `endAtMs`, `durationMs` and `direction` props as the iOS
`Timer`. A timer that has already finished when the widget renders holds at its final value
instead of counting past it.
