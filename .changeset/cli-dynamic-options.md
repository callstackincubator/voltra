---
'voltra': minor
---

`voltra apply` now supports `dynamicOptions` on `appIntent.parameters`, so a parameter can pick from choices the app sets at runtime with `setWidgetParameterOptions` on both iOS and Android, the same as with Expo prebuild. Previously `voltra apply` stopped with an error when a widget set it.
