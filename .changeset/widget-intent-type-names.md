---
'@use-voltra/ios-client': minor
'@use-voltra/expo-plugin': minor
'voltra': patch
---

Let a configurable widget name its generated intent (`appIntent.intentName`) and a `dynamicOptions` entity (`entityName`), so moving an existing widget to Voltra keeps the Edit Widget choices people made. Widgets that share the names share one generated type, and a shared entity's choices are stored once under its name, so `setWidgetParameterOptions` on any of those widgets sets and reloads them all. Prebuild rejects names that aren't Swift identifiers, names starting with `Voltra`, one name used for two kinds of type, and widgets sharing an intent with different parameters. Both options work with Expo prebuild only; `voltra apply` stops with an error instead of dropping them.
