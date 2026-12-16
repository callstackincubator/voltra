---
'@use-voltra/ios-client': patch
'@use-voltra/android-client': patch
'@use-voltra/metro': patch
'@use-voltra/expo-plugin': patch
---

Apps built with the React Native CLI no longer get Expo installed as a peer dependency. Expo is still used, and still needs to be installed, in Expo projects.
