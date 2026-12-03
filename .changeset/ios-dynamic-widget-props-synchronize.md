---
'@use-voltra/ios-client': patch
---

Server-driven Dynamic Widgets on iOS devices now commit fetched props and report `env.serverUpdate.status` as `fresh` with a `fetchedAt`. Before, a device where `UserDefaults.synchronize()` returned false recorded every fetch as a `render` error, so `fetchedAt` stayed unset and the ETag was never stored.
