---
'voltra': minor
---

`voltra apply` now supports `configurationScreen` on Android widgets, so users can change a widget's `appIntent` values from the launcher's Reconfigure action on Android 12 and newer, the same as with Expo prebuild. Previously `voltra apply` stopped with an error when a widget set it. Turning the option off again removes the generated files and the activity from the manifest.
