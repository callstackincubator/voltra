---
'voltra': patch
---

`voltra apply --platform ios` no longer generates a widget extension that fails to build with "Unable to resolve module dependency: 'VoltraRuntime'". Since 2.4.0 the generated `VoltraWidgetBundle.swift` imported the app's module instead of `VoltraWidgetRuntime`, the module the widget extension links. Run `voltra apply --platform ios` again after updating.
