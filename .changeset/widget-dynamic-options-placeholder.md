---
'@use-voltra/ios-client': minor
'@use-voltra/expo-plugin': minor
'voltra': minor
---

Let a `dynamicOptions` parameter declare a `placeholder`, a plain string or a locale map, that the Edit Widget sheet shows while nothing is picked, instead of repeating the parameter's title as its value. A placement that shows it still gets the first choice in `env.configuration`. Prebuild and `voltra apply` reject a `placeholder` without `dynamicOptions`, and prebuild rejects widgets that share an `entityName` with different placeholders.
