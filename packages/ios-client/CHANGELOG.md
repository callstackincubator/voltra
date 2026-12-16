# @use-voltra/ios-client

## 2.9.1

### Patch Changes

- @use-voltra/compiler@2.9.1
- @use-voltra/expo-plugin@2.9.1
- @use-voltra/ios@2.9.1

## 2.9.0

### Patch Changes

- f31e90e: Apps built with the React Native CLI no longer get Expo installed as a peer dependency. Expo is still used, and still needs to be installed, in Expo projects.
- Updated dependencies [b856d09]
- Updated dependencies [f31e90e]
  - @use-voltra/ios@2.9.0
  - @use-voltra/expo-plugin@2.9.0
  - @use-voltra/compiler@2.9.0

## 2.8.1

### Patch Changes

- @use-voltra/compiler@2.8.1
- @use-voltra/expo-plugin@2.8.1
- @use-voltra/ios@2.8.1

## 2.8.0

### Minor Changes

- f36be62: Dynamic Widgets on iOS can export `timeline(props)` from their entry to be drawn again at known times between reloads and fetches, so a schedule changes on time instead of at the next reload. It works with or without a `serverUpdate`. The export returns `Date`s or epoch milliseconds; anything other than an array of Dates or epoch milliseconds throws and is logged. A widget without the export costs nothing extra.
- aa001c6: Let an Edit Widget parameter pick from choices the app sets at runtime with `setWidgetParameterOptions` (`dynamicOptions: true`). A placement whose choice is no longer listed falls back to the first choice, and with no choices the parameter is `""`. Each placement's choice is part of its server request `configuration`, so server-driven widgets fetch per choice. `setWidgetParameterOptions` rejects empty or duplicate values, an unknown widget (`VOLTRA_WIDGET_NOT_FOUND`), a payload-driven widget (`VOLTRA_WIDGET_KIND_MISMATCH`) and a parameter not declared with `dynamicOptions` (`VOLTRA_WIDGET_PARAMETER_NOT_DECLARED`), and `clearWidget` and `clearAllWidgets` also remove the stored choices. `dynamicOptions` works with Expo prebuild only; `voltra apply` stops with an error instead of dropping it.
- 6bbc4e3: Let a configurable widget name its generated intent (`appIntent.intentName`) and a `dynamicOptions` entity (`entityName`), so moving an existing widget to Voltra keeps the Edit Widget choices people made. Widgets that share the names share one generated type, and a shared entity's choices are stored once under its name, so `setWidgetParameterOptions` on any of those widgets sets and reloads them all. Prebuild rejects names that aren't Swift identifiers, names starting with `Voltra`, one name used for two kinds of type, and widgets sharing an intent with different parameters. Both options work with Expo prebuild only; `voltra apply` stops with an error instead of dropping them.

### Patch Changes

- b68abab: Server-driven Dynamic Widgets on iOS devices now record a successful fetch as `fresh` with a `fetchedAt`, and store its ETag. Before, on devices where `UserDefaults.synchronize()` returned false, every fetch was reported as a `render` error even though the new props were saved and shown.
- Updated dependencies [aa001c6]
  - @use-voltra/expo-plugin@2.8.0
  - @use-voltra/compiler@2.8.0
  - @use-voltra/ios@2.8.0

## 2.7.1

### Patch Changes

- 2893304: Server-driven Dynamic Widgets now show the first fetch after their widget process starts, instead of discarding it and waiting for the next interval.
- ff961f2: After a normal launch, the React tree on iOS no longer remounts on the first foreground or on the first `isHeadless()` / `useIsHeadless()` call.
- 7462d5f: Settings passed to `setWidgetServerUpdate(..., { widgetId })` now apply to server-driven Dynamic Widgets that have configuration parameters. Before, those widgets ignored the widget's URL, interval, method, headers and body, and used the global or app.json values.
  - @use-voltra/compiler@2.7.1
  - @use-voltra/expo-plugin@2.7.1
  - @use-voltra/ios@2.7.1

## 2.7.0

### Minor Changes

- e3b9cc3: iOS now supports `style.backgroundImage` with CSS gradients (`linear-gradient`, `radial-gradient`, `conic-gradient`), so the same style renders its gradient on both iOS and Android. The gradient is painted over `backgroundColor`. Gradient strings in `backgroundColor` keep working.
- 98ffad6: iOS Dynamic Widgets no longer hide render failures. A debug build now shows an error view on the Home Screen with the widget id, the failing stage, the error message and the stack, and on iOS 17 and later tapping it reloads the bundle from Metro and retries. A release build keeps the last render of each widget, configuration, size and appearance that succeeded instead of falling back to the placeholder after a bad props update or locale change. Each failed render is logged under the `widget` category. A Dynamic Live Activity bundle that throws while evaluating now fails the evaluation even after an earlier good evaluation in the same JavaScript context, where it used to keep silently using the previous `render`.

### Patch Changes

- 4e83ee2: iOS gradients whose color stops have no explicit positions, such as `linear-gradient(to right, red, blue)`, now render. Before, they rendered nothing unless the first and last stops had positions, so `radial-gradient(circle, red, blue)`, `conic-gradient(red, blue)` and `linear-gradient(to right, red 0%, blue)` were all affected.
- 3205508: The in-app `VoltraView` now starts from its own default props. It used to read its first props from the base view's default props, which aborted Debug builds (seen on React Native 0.88 / Expo SDK 58) and was undefined behaviour in Release builds.
- Updated dependencies [e3b9cc3]
  - @use-voltra/ios@2.7.0
  - @use-voltra/compiler@2.7.0
  - @use-voltra/expo-plugin@2.7.0

## 2.6.1

### Patch Changes

- ac7ad2d: Release builds of iOS Dynamic Widgets now include each widget's JS bundle after a fresh `expo prebuild` (including EAS and other CNG builds). Before, the widget extension's bundling step was overwritten to bundle only Live Activities, so widgets couldn't load their bundle in release.
  - @use-voltra/compiler@2.6.1
  - @use-voltra/expo-plugin@2.6.1
  - @use-voltra/ios@2.6.1

## 2.6.0

### Patch Changes

- @use-voltra/compiler@2.6.0
- @use-voltra/expo-plugin@2.6.0
- @use-voltra/ios@2.6.0

## 2.5.0

### Minor Changes

- 7c1405c: Read Live Activity push state at any time: `getLiveActivityPushTokens()` returns the push token of every running Live Activity, `getLiveActivityPushToStartToken()` returns the push-to-start token, and `areLiveActivitiesEnabled()` reports whether the user allows Live Activities. A new `activityEnablementChanged` event fires when that setting changes.

  Button and toggle taps (`interaction` events) are no longer delivered twice. A tap your app already handled is not replayed on the next launch or reload, and a tap made while your app was killed or in the background arrives once your `interaction` listener is attached and the app is running. Taps are kept for up to 15 minutes (the 100 most recent), each event carries a unique `id`, and a mounted `VoltraView` no longer takes taps meant for your Live Activities. Keeping taps across launches, and receiving taps handled outside your app's process, requires `groupIdentifier` in the plugin config. Taps queued by an earlier release are discarded on upgrade. Code that subscribed to `getNativeVoltra().onInteraction` directly must switch to `addVoltraListener('interaction')`.

### Patch Changes

- @use-voltra/compiler@2.5.0
- @use-voltra/expo-plugin@2.5.0
- @use-voltra/ios@2.5.0

## 2.4.0

### Minor Changes

- a268ec2: Every Voltra component accepts a `modifiers` prop that applies platform-native modifiers on top of
  its style. `Voltra.modifiers` provides SwiftUI modifiers such as `widgetURL`, `containerBackground`,
  `privacySensitive`, `contentTransition` and `clipShape`; `VoltraAndroid.modifiers` provides Jetpack
  Glance modifiers such as `semantics`, `appWidgetBackground`, `background`, `size` and `visibility`.
  Passing a modifier from the other platform is a type error, and a modifier the device does not
  support is skipped instead of breaking the widget. Native modifiers are meant for Dynamic Widgets and
  Dynamic Live Activities; they count against the payload size limit of pushed updates.
- 8beedea: The Edit Widget sheet can be translated. `appIntent.parameters[].title` accepts locale maps like
  `displayName`, and a parameter can list `options` (`[{ "value": "metric", "title": "Metric" }]`),
  which iOS shows as a picker while `env.configuration` still receives the `value`. On Android the
  same titles are stored as string resources for a configuration screen you build in the app.

  Widgets now declare the same languages as the app, taken from the Expo `locales` config,
  `ios.infoPlist.CFBundleLocalizations`, widget locale maps and the app's development language. On
  iOS this decides which language `env.locale` resolves to; before, only languages with a translated
  gallery label counted.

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

- 8beedea: On iOS, `env.locale` in Dynamic Widgets and Dynamic Live Activities is now a BCP-47 tag such as
  `pl-PL` instead of `pl_PL`, matching Android and the documented type. Passing it to `Intl` or
  `toLocaleString` no longer throws a `RangeError`. If your widget compared `env.locale` against the
  underscore form, switch to the hyphenated one.
- 935f7d5: iOS builds no longer fail with "Multiple commands produce … Metadata.appintents"
  or a missing `VoltraRuntime-Swift.h` when the app uses `use_frameworks!`
  (`ios.useFrameworks` in app.json, common on EAS). Since 2.3.0 the `Voltra` and
  `VoltraWidget` pods shared one module name, so under frameworks linkage they
  produced identically named build products. The widget extension pod now compiles
  as `VoltraWidgetRuntime` while the app pod stays `VoltraRuntime`; run
  `expo prebuild` again after updating so the generated Swift files pick up the
  new import.
- a268ec2: `animation`, `transition` and `contentTransition` modifiers now animate in `VoltraView` as they do in
  widgets and Live Activities, and view state such as a timer's start time survives updates.
- Updated dependencies [a268ec2]
- Updated dependencies [8beedea]
- Updated dependencies [8beedea]
  - @use-voltra/ios@2.4.0
  - @use-voltra/expo-plugin@2.4.0
  - @use-voltra/compiler@2.4.0

## 2.3.2

### Patch Changes

- 3ba1b1b: The hot-reload hook used by both platforms is now a single shared implementation in
  @use-voltra/core, re-exported by the iOS and Android packages instead of being duplicated in
  each client. No API changes for apps.
- Updated dependencies [910e7fe]
- Updated dependencies [3ba1b1b]
  - @use-voltra/ios@2.3.2
  - @use-voltra/compiler@2.3.2
  - @use-voltra/expo-plugin@2.3.2

## 2.3.1

### Patch Changes

- @use-voltra/compiler@2.3.1
- @use-voltra/expo-plugin@2.3.1
- @use-voltra/ios@2.3.1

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
- c991b65: Add an optional `kind` to iOS widget configs. It overrides the WidgetKit kind (default
  `Voltra_Widget_<id>`), so a widget migrated from a hand-written WidgetKit extension keeps
  its identity and stays on users' Home Screens instead of turning into a placeholder. The
  override is written to both Info.plists as `Voltra_WidgetKinds` and used for timeline
  reloads, `getActiveWidgets`, and orphaned-data cleanup. Supported by both the Expo config
  plugin and `voltra apply`.
- 413d6b4: Server-driven Dynamic Widgets now fetch, cache, and store props per placement
  instead of per widget. When a widget has configuration parameters (Android
  instance configuration, or the iOS Edit Widget sheet), every request now
  carries the placement's merged configuration as `instance` (a stable hash) and
  `configuration` (canonical JSON) query parameters, so a backend can answer a
  London placement and a New York placement of the same widget differently from
  one endpoint. Two placements with identical configuration share one fetch, one
  cached response, and one props slot, so fetch count scales with the number of
  distinct configurations, not the number of placements. `env.instance` carries
  the same hash to the widget, and is `undefined` for a widget with no
  configuration parameters — which keeps sending the same request and sharing
  the same props slot exactly as it did before. `instance` and `configuration`
  join the reserved query keys `setWidgetServerUpdate` rejects.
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

- 58235a7: Widget files can now import `StyleSheet` and `Platform` from `react-native`, so widget styles
  can live outside the element tree the same way they do elsewhere in an app. Previously any
  import from `react-native` in a widget file failed `voltra apply` and `expo prebuild` with
  `Unexpected token 'typeof'`, and Dynamic Widgets rejected the import at bundle time.

  Inside a widget, `Platform.OS` is the platform being built for, and `StyleSheet.create` returns
  the styles unchanged. Other `react-native` APIs — components, `Dimensions`, `Animated`,
  `PixelRatio`, deep `react-native/...` paths — are rejected with a message naming the symbol
  instead of misbehaving at render time.

  Importing `@use-voltra/ios-client` or `@use-voltra/android-client` from a widget file now
  resolves to the matching rendering package in `voltra apply` and in Dynamic Widget bundles too,
  matching what prebuild already did.

  Projects that keep their Babel setup in `babel.config.json`, `babel.config.ts`, or any other
  filename Babel discovers on its own now have it applied to widget code by `voltra apply`, which
  previously looked only for `babel.config.js`, `.cjs`, and `.mjs`.

  `@use-voltra/expo-plugin`'s widget evaluation helpers changed shape for the config plugins that
  consume them: `evaluateWidgetModuleExports` and `evaluateWidgetModule` now take
  `(filePath, { projectRoot, platform })` instead of `(projectRoot, filePath, warnedRedirects)`,
  `prerenderWidgetState` takes the target platform as a fourth argument, and `MODULE_EXTENSIONS`
  is no longer exported — module resolution now lives in `@use-voltra/compiler`. Projects using
  the published Expo plugins are unaffected; only direct callers of these helpers need updating.

### Patch Changes

- 7f84f4d: Dynamic Live Activities now apply `activityBackgroundTint` in the small
  activity family (Apple Watch Smart Stack and CarPlay), matching legacy Live
  Activities. Previously the tint was only applied to the Lock Screen
  presentation.
- 6410bed: Dynamic Widget build environments now report the installed Voltra client package version instead of a stale hardcoded version.
- a06a26f: Fix the iOS config plugin dropping the app's URL schemes from `Info.plist`. `ensureURLScheme`
  wrote `ios.infoPlist.CFBundleURLTypes`, which trips the property guard around Expo's own
  `withScheme` mod: once that key is set, Expo stops writing `CFBundleURLTypes` altogether, so
  `expo.scheme` never reached the built app and deep links into it failed. The plugin now only
  tops up a `CFBundleURLTypes` list the app already owns, and reads array `scheme` / `ios.scheme`
  values instead of falling back to the bundle identifier whenever `scheme` is not a string. The
  widget extension's `Info.plist` gets the same scheme list, so relative Live Activity links resolve
  to the app's own scheme when `scheme` is an array.
- 98be256: Widgets and Live Activities on iOS now pick up a style change even when the payload
  reuses the same deduplicated style slot, so a timeline entry that only recolors an
  otherwise unchanged label no longer keeps the previous colour on screen. The same
  applies to labels, gauge and progress captions, mask elements and image fallbacks
  whose content is shared between elements.
- 24accaf: Server-driven iOS widgets now keep showing the latest server content when the native refresh button is tapped, when several widget instances reload at once, or when a fetch fails. Previously such reloads could reset the widget to its initial state when no App Group was configured or when locally pushed timeline data existed.
- Updated dependencies [7492c5e]
- Updated dependencies [b856fa7]
- Updated dependencies [6410bed]
- Updated dependencies [65bf5be]
- Updated dependencies [58235a7]
  - @use-voltra/expo-plugin@2.3.0
  - @use-voltra/ios@2.3.0
  - @use-voltra/compiler@2.3.0

## 2.2.0

### Minor Changes

- 42996c5: Add typed, JSON-serializable runtime-props update APIs for entry-based Dynamic Widgets on both platforms:

  - Android adds `updateAndroidDynamicWidget`, persists the latest props per widget ID in private `SharedPreferences`, passes them into the Hermes render path, and refreshes only matching Glance receiver instances.
  - iOS adds `updateDynamicWidget`, persists the latest props per widget ID in App Group `UserDefaults`, passes them into the JavaScriptCore/WidgetKit render path, and reloads only the matching WidgetKit kind.

  Both platforms default to `{}` when no props are stored. On iOS, configure `groupIdentifier` so the app and WidgetKit extension can share runtime props. Rebuild the native Android and iOS apps after upgrading so the new TurboModule methods and native props persistence are included.

- 691b43f: Restructure the widget Xcode integration and fix signing, versioning, and misconfiguration behavior.

  - Widget code signing now mirrors the main app per build configuration (Debug→Debug,
    Release→Release) instead of copying the first configuration's settings into both, so
    manual-signing release builds get the correct provisioning profile.
  - The widget's `MARKETING_VERSION` and `CURRENT_PROJECT_VERSION` now follow `expo.version`
    and `expo.ios.buildNumber` (falling back to the previous `1.0`/`1` when unset), matching
    App Store Connect's requirement that an appex version match its host app.
  - The plugin now throws an actionable error when `expo.ios.bundleIdentifier` is missing
    instead of silently skipping widget setup.
  - Internally, target setup is collapsed into a single idempotent ensure pipeline and build
    phases are matched semantically rather than by comment strings.

### Patch Changes

- 97aefe4: Harden the generated Podfile widget-target block.

  The block is now delimited by `# @voltra-widget-target BEGIN/END` markers and upserted
  idempotently (legacy unmarked blocks are migrated, renamed targets update in place). The
  embedded Ruby raises an actionable error when `@use-voltra/ios-client` cannot be resolved
  instead of generating a broken target, and the podspec path is canonicalized with
  `File.realpath` so pnpm and bun symlinked installs resolve correctly.

- 121fa8d: Fix Xcode project corruption when the app already contains another app extension.

  The config plugin now scopes all pbxproj mutations to the widget's own objects: file
  references resolve through the widget's PBXGroup instead of by bare path, build phases are
  created empty and populated without adopting other targets' PBXBuildFiles, and an existing
  "Embed App Extensions" phase is reused (detected via `dstSubfolderSpec == 13`) instead of
  duplicated. Resolves the `[Xcodeproj] Consistency issue: no parent for object` and
  `Cycle inside <target>` failures during `pod install`, and makes repeated `expo prebuild`
  runs idempotent.

  - @use-voltra/compiler@2.2.0
  - @use-voltra/expo-plugin@2.2.0
  - @use-voltra/ios@2.2.0

## 2.0.0

### Major Changes

- 3833dfe: **Breaking change.** Voltra’s iOS native code now requires a **minimum deployment target of iOS 16.4** (bumped from the previous minimum). Raise it everywhere it matters (Xcode targets, `expo-build-properties`, CocoaPods, and CI), so you are not still building for 16.3 or lower.

  This release also brings **Expo SDK 56** compatibility; you can upgrade Expo on your own timeline and you **do not** need to be on SDK 56 before adopting this Voltra version.

### Minor Changes

- 9a0857d: Add an `accentedRenderingMode` prop to the iOS `Image` component for iOS 18+ Home Screen widgets. When the widget renders in `accented` or `vibrant` mode, the prop maps to SwiftUI's `widgetAccentedRenderingMode(_:)` so consumers can opt individual images out of the system's default desaturation (e.g. pass `"fullColor"` to keep an image's original colors over the tinted backdrop). It is a no-op on iOS &lt; 18, in Live Activities, and in `fullColor` widget mode.

### Patch Changes

- ef9f1da: Add a reactive `useIsHeadless()` helper for iOS headless launches and update iOS headless launch handling so apps can render again when users open them from a background launch.
- Updated dependencies [3833dfe]
- Updated dependencies [9a0857d]
- Updated dependencies [948eb15]
  - @use-voltra/expo-plugin@2.0.0
  - @use-voltra/ios@2.0.0

## 1.4.1

### Patch Changes

- a5a315b: Fix `maxLines` text truncation on Android widgets so line limits apply correctly.
- iOS home screen widgets now match Tinted and Clear system appearances: no more default opaque white card behind your widget, with colors and gradients adjusted so content stays readable.
- Updated dependencies [a5a315b]
- Updated dependencies
  - @use-voltra/ios@1.4.1

## 1.4.0

### Minor Changes

- Work on decomposing Voltra into smaller packages continues, and more pieces have moved from the umbrella package into the respective `@use-voltra/*` packages. You should still use the `voltra` umbrella for your app.

### Patch Changes

- Updated dependencies
  - @use-voltra/ios@1.4.0
