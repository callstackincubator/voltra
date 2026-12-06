---
'@use-voltra/ios-client': patch
---

Debug widgets on iOS now load their bundle from the Metro server the app loaded from, so they work
when Metro runs on a port other than 8081 instead of requesting the bundle from localhost:8081.
