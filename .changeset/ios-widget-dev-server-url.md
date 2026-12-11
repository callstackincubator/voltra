---
'@use-voltra/ios-client': patch
---

In debug builds, Dynamic Widgets and Dynamic Live Activities on iOS now load their bundles from the
Metro server the app loaded from, so they work when Metro runs on a port other than 8081 instead of
requesting them from localhost:8081.
