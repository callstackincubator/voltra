---
'@use-voltra/ios-client': patch
---

Server-driven Dynamic Widgets on iOS devices now record a successful fetch as `fresh` with a `fetchedAt`, and store its ETag. Before, on devices where `UserDefaults.synchronize()` returned false, every fetch was reported as a `render` error even though the new props were saved and shown.
