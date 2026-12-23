# @use-voltra/ios

## 2.9.1

### Patch Changes

- @use-voltra/core@2.9.1

## 2.9.0

### Patch Changes

- b856d09: Since 2.4.0, apps built with the React Native CLI failed to bundle with "Export namespace should be first transformed by `@babel/plugin-transform-export-namespace-from`". They now bundle without it, and no extra Babel plugin is needed. Expo apps were not affected.
  - @use-voltra/core@2.9.0

## 2.8.1

### Patch Changes

- @use-voltra/core@2.8.1

## 2.8.0

### Patch Changes

- @use-voltra/core@2.8.0

## 2.7.1

### Patch Changes

- @use-voltra/core@2.7.1

## 2.7.0

### Minor Changes

- e3b9cc3: iOS now supports `style.backgroundImage` with CSS gradients (`linear-gradient`, `radial-gradient`, `conic-gradient`), so the same style renders its gradient on both iOS and Android. The gradient is painted over `backgroundColor`. Gradient strings in `backgroundColor` keep working.

### Patch Changes

- @use-voltra/core@2.7.0

## 2.6.1

### Patch Changes

- @use-voltra/core@2.6.1

## 2.6.0

### Patch Changes

- @use-voltra/core@2.6.0

## 2.5.0

### Patch Changes

- @use-voltra/core@2.5.0

## 2.4.0

### Minor Changes

- a268ec2: Every Voltra component accepts a `modifiers` prop that applies platform-native modifiers on top of
  its style. `Voltra.modifiers` provides SwiftUI modifiers such as `widgetURL`, `containerBackground`,
  `privacySensitive`, `contentTransition` and `clipShape`; `VoltraAndroid.modifiers` provides Jetpack
  Glance modifiers such as `semantics`, `appWidgetBackground`, `background`, `size` and `visibility`.
  Passing a modifier from the other platform is a type error, and a modifier the device does not
  support is skipped instead of breaking the widget. Native modifiers are meant for Dynamic Widgets and
  Dynamic Live Activities; they count against the payload size limit of pushed updates.
- 8beedea: Dynamic Widgets and Dynamic Live Activities receive the user's language and regional settings on
  `env`: `preferredLanguages`, `layoutDirection`, `hourCycle` (matching the 12/24-hour setting),
  `timeZone`, `measurementSystem`, `calendar` and `firstDayOfWeek`, alongside `locale`.
  `resolveLocale(env, messages)` picks the best translation with the same fallback order as
  localized initial states, and `pickLocalizedValue` is exported from `@use-voltra/core`,
  `@use-voltra/ios` and `@use-voltra/android`.

  `setDynamicWidgetLocale(tag | null)` renders widgets in a language the app chooses. The tag reaches
  every render as `env.appLocale`, and placed widgets and running Dynamic Live Activities render
  again at once. On iOS it needs `groupIdentifier` in the plugin configuration.

  Android Dynamic Widgets render again after the device language, the app's per-app language or the
  regional preferences change, even when the app is not running. A light/dark or language change
  within 45 seconds of the last render now renders the widget again; before, it was ignored.

### Patch Changes

- Updated dependencies [a268ec2]
- Updated dependencies [8beedea]
  - @use-voltra/core@2.4.0

## 2.3.2

### Patch Changes

- 910e7fe: Shared plumbing types (`EventSubscription`, the `PreloadImage*` types, and the
  `WidgetServer*` types) now have one canonical definition in `@use-voltra/core` instead of
  duplicated copies in `@use-voltra/ios` and `@use-voltra/android`. Import surfaces are unchanged:
  both platform packages still export these names, and `UpdateWidgetOptions` remains iOS-only.
- 3ba1b1b: The hot-reload hook used by both platforms is now a single shared implementation in
  @use-voltra/core, re-exported by the iOS and Android packages instead of being duplicated in
  each client. No API changes for apps.
- Updated dependencies [910e7fe]
- Updated dependencies [3ba1b1b]
  - @use-voltra/core@2.3.2

## 2.3.1

### Patch Changes

- @use-voltra/core@2.3.1

## 2.3.0

### Minor Changes

- 7492c5e: Add Dynamic Live Activities (experimental): bundle a Live Activity's rendering
  definition in the app and drive it with a small JSON props record instead of a
  fully rendered payload on every update. Configure definitions via the iOS
  plugin's `liveActivities` option, start and update them with the new
  `getDynamicLiveActivityDefinitionIds`, `startDynamicLiveActivity`, and
  `updateDynamicLiveActivity` APIs, and iterate with hot reload and push
  updates through Metro's dedicated Dynamic Live Activity pipeline.
- b856fa7: Charts accept a `yScale` prop that pins the y-axis. Pass `{ min, max }` for a fixed window, or a
  single bound such as `{ min: 0 }` to keep the baseline at zero while the other side follows the
  data. Pinned bounds win over the automatic range on both platforms, and values outside them are
  clipped to the plot.
- 65bf5be: Dynamic Widgets can now be server-driven: give a widget both `entry` and `serverUpdate` and the device fetches a plain JSON object from your endpoint and hands it to the bundled JS as props, instead of your server having to run Voltra's renderer and return UI (issue #176). The backend can be written in any language.

  - `serverUpdate.url` is now optional. `"serverUpdate": {}` marks a widget server-driven with the URL supplied at runtime, which covers per-tenant backends whose URL is only known after login.
  - New `setWidgetServerUpdate(settings, { widgetId })` and `clearWidgetServerUpdate({ widgetId })` on both platforms let an app change a server-driven widget's `url`, `intervalMinutes`, `method`, `query`, `headers` and `body` at runtime, or set `enabled: false` to stop fetching and drive the widget itself. Settings apply to both render engines, so payload widgets gain runtime URLs and non-GET requests too.
  - `setWidgetServerCredentials` and `clearWidgetServerCredentials` are deprecated in favour of `setWidgetServerUpdate` with an `Authorization` header. They keep their signatures and read and write the same stored records, so nothing migrates on device; they will be removed in a later major.
  - Widgets rendered from fetched props get `env.serverUpdate` with `status`, `fetchedAt`, `error` and `httpStatus`, so a widget can show "updated 3 min ago" or dim itself when the data is stale. It is `undefined` on widgets without a `serverUpdate`.
  - Every server request now also carries a `locale` query parameter, and redirects are followed only within the host the app configured. A widget with an `entry` also sends `If-None-Match` when the previous response had an `ETag`, and honours `Cache-Control: max-age` and `Retry-After` when scheduling its next fetch; a payload widget's request stays unconditional. Dynamic Widgets do not send `family`: one fetch serves every size, so props must be size-agnostic and the entry picks its layout from `env.widgetFamily`.
  - A widget with `entry` and `serverUpdate` defaults to a 15 minute interval on both platforms, and a shorter one is raised to 15 with a warning rather than failing the build. On iOS such a widget requires `ios.groupIdentifier`, because the fetched props are shared with the widget extension through the App Group.
  - `serverUpdate.url` values that are not absolute `http(s)` URLs are now rejected when the native project is generated; plain `http` to a non-local host is reported as a warning, because release builds block cleartext traffic.
  - `clearWidgetServerUpdate()` with no `widgetId` is the logout gesture: it drops the runtime settings and everything the server last sent, so a Dynamic Widget goes back to `{}` with `env.serverUpdate.status` of `never` rather than showing the previous account's data.

  The one behaviour change: `entry` plus `serverUpdate` used to be accepted and ignore the URL. Apps with that config now fetch. Until the endpoint returns props the widget shows its initial state as before, and a payload-shaped response is rejected with a log line naming the mismatch.

  Android widget receivers no longer inline the server URL and interval; they come from a generated `assets/voltra/widget_server_defaults.json`. Run `expo prebuild` or `voltra apply` to regenerate them, as with any generator change.

### Patch Changes

- Updated dependencies [b856fa7]
- Updated dependencies [413d6b4]
- Updated dependencies [65bf5be]
  - @use-voltra/core@2.3.0

## 2.2.0

### Patch Changes

- @use-voltra/core@2.2.0

## 2.0.0

### Minor Changes

- 9a0857d: Add an `accentedRenderingMode` prop to the iOS `Image` component for iOS 18+ Home Screen widgets. When the widget renders in `accented` or `vibrant` mode, the prop maps to SwiftUI's `widgetAccentedRenderingMode(_:)` so consumers can opt individual images out of the system's default desaturation (e.g. pass `"fullColor"` to keep an image's original colors over the tinted backdrop). It is a no-op on iOS &lt; 18, in Live Activities, and in `fullColor` widget mode.
- 948eb15: Add SVG support to image preloading on iOS and Android.

## 1.4.1

### Patch Changes

- a5a315b: Fix `maxLines` text truncation on Android widgets so line limits apply correctly.
- iOS home screen widgets now match Tinted and Clear system appearances: no more default opaque white card behind your widget, with colors and gradients adjusted so content stays readable.
- Updated dependencies [a5a315b]
- Updated dependencies
  - @use-voltra/core@1.4.1

## 1.4.0

### Minor Changes

- Work on decomposing Voltra into smaller packages continues, and more pieces have moved from the umbrella package into the respective `@use-voltra/*` packages. You should still use the `voltra` umbrella for your app.

### Patch Changes

- Updated dependencies
  - @use-voltra/core@1.4.0

## 1.3.0

### Minor Changes

- 27e3db1: Add chart components for iOS and Android widgets and Live Activities, including bar, line, area, point, rule, and pie/donut charts.
- 672d91f: Add support for server-driven Home Screen widgets on iOS and Android, so widgets can refresh with content from your backend even when the app is closed.

### Patch Changes

- 0d30973: Fixed duplicate push-to-start token events being fired when a Live Activity starts or ends. Previously, iOS would re-deliver the same token on activity lifecycle changes, causing spurious token update callbacks to reach JavaScript. These duplicates are now suppressed.

  Fixed image preloading to correctly propagate errors so callers receive accurate failure information when images cannot be downloaded or saved.

- b1efcad: Fix timer digits shifting during countdown and stopwatch in relative mode.
