---
'@use-voltra/android-client': patch
---

Android widgets with a preview image no longer fail to build when the widget id contains uppercase letters, such as `WeatherWidget`. The Gradle build used to stop in `mergeDebugResources` with "'W' is not a valid file-based resource name character". Run `npx expo prebuild --clean` to fix an existing project. A plain `expo prebuild` leaves the old file in place.
