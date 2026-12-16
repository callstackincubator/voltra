---
'@use-voltra/ios': patch
'@use-voltra/android': patch
---

Since 2.4.0, apps built with the React Native CLI failed to bundle with "Export namespace should be first transformed by `@babel/plugin-transform-export-namespace-from`". They now bundle without it, and no extra Babel plugin is needed. Expo apps were not affected.
