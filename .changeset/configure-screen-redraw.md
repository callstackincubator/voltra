---
'@use-voltra/android-client': patch
---

On Android, the widget configuration screen now starts the redraw and waits for the widget to draw (up to 3 seconds) while it is still in the foreground, so a device that holds back an app's background work should no longer delay it. This is meant to fix a widget showing its old values for a long time after saving, and "Metro unreachable" appearing in debug builds when the delayed redraw finally ran.
