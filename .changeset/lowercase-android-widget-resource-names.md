---
'voltra': patch
---

`voltra apply` no longer produces an Android project that fails to build when a widget id contains uppercase letters, such as `WeatherWidget`. The Gradle build used to stop in `mergeDebugResources` with "'W' is not a valid file-based resource name character". Run `voltra apply` again to fix an existing project: it renames the generated widget resource files and updates the manifest.
