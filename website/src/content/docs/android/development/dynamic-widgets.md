---
title: "Dynamic Widgets"
description: "Write Android widgets whose entry component renders on the device and reacts to app-supplied props and device state such as locale and color scheme."
---

Dynamic Widgets run their entry component on-device and can react to both app-supplied runtime props and current device state. Declare a Dynamic Widget in the widget config (`app.json` with Expo, `voltra.config.ts` with the React Native CLI) with a stable `id` and an explicit `entry`, then default-export the Dynamic Widget from the `entry` file.

Your Dynamic Widget can react to:

- `env.widgetFamily`, the widget's current size in dp, such as `"180x110"` (see [Adapting to the widget's size](#adapting-to-the-widgets-size))
- `env.colorScheme`
- `env.locale`, `env.preferredLanguages`, `env.hourCycle`, `env.timeZone` and the other [locale fields](/android/development/localization)
- `env.configuration`
- `AndroidDynamicColors` tokens, which resolve to the current Material You palette natively

When you change the widget config, run Expo Prebuild or Voltra Apply so the updated Dynamic Widget configuration is available on device. If you change only the Dynamic Widget JS, reopen the app in development and the Dynamic Widget updates automatically.

## Set up Metro

Dynamic Widgets require `@use-voltra/metro` in the app project. Install it alongside the Android packages:

```sh
npm install @use-voltra/metro
```

Wrap the app's existing Metro config with `withVoltra`:

```js title="metro.config.js"
const { getDefaultConfig } = require('expo/metro-config')
const { withVoltra } = require('@use-voltra/metro')

const config = getDefaultConfig(__dirname)

module.exports = withVoltra(config)
```

In a React Native CLI app, wrap the config from `@react-native/metro-config` instead:

```js title="metro.config.js"
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config')
const { withVoltra } = require('@use-voltra/metro')

const config = {}

module.exports = withVoltra(mergeConfig(getDefaultConfig(__dirname), config))
```

## How to use it

1. Add an Android Dynamic Widget declaration to the widget config with an `id`, an `entry`, and any Dynamic Widget metadata you need.
2. Default-export the Dynamic Widget function or component from the module named by `entry`.
3. Use `initialStatePath` if you want a pre-rendered first view.
4. Re-run Expo Prebuild or Voltra Apply after updating the widget config.
5. Keep Android and iOS Dynamic Widget declarations separate; the same `id` can exist on both platforms because each platform is configured separately.

```tsx
// widgets/android/inbox-widget.tsx
import { AndroidDynamicColors, VoltraAndroid, type WidgetEnvironment } from '@use-voltra/android'

type InboxDynamicWidgetProps = {
  // Optional because the Dynamic Widget receives {} before its first runtime props update.
  unreadCount?: number
}

type InboxDynamicWidgetConfiguration = {
  label?: string
}

export default function InboxDynamicWidget(
  props: InboxDynamicWidgetProps = {},
  env: WidgetEnvironment<InboxDynamicWidgetConfiguration> = {} as WidgetEnvironment<InboxDynamicWidgetConfiguration>
) {
  const unreadCount = props.unreadCount ?? 0
  const label = env.configuration?.label ?? 'Inbox'

  // Format with the user's locale, 12/24-hour setting and time zone.
  const renderedAt = (env.date ? new Date(env.date) : new Date()).toLocaleTimeString(env.locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: env.hourCycle,
    timeZone: env.timeZone,
  })

  return (
    <VoltraAndroid.Column
      style={{ width: '100%', height: '100%', padding: 16, backgroundColor: AndroidDynamicColors.surface }}
      verticalAlignment="center-vertically"
    >
      <VoltraAndroid.Text style={{ color: AndroidDynamicColors.onSurface, fontSize: 18 }}>{label}</VoltraAndroid.Text>
      <VoltraAndroid.Text style={{ color: AndroidDynamicColors.primary, fontSize: 24 }}>
        {unreadCount} unread
      </VoltraAndroid.Text>
      <VoltraAndroid.Text style={{ color: AndroidDynamicColors.onSurfaceVariant }}>
        Size: {env.widgetFamily}
      </VoltraAndroid.Text>
      <VoltraAndroid.Text style={{ color: AndroidDynamicColors.onSurfaceVariant }}>
        Scheme: {env.colorScheme ?? 'light'}
      </VoltraAndroid.Text>
      <VoltraAndroid.Text style={{ color: AndroidDynamicColors.onSurfaceVariant }}>
        Rendered: {renderedAt}
      </VoltraAndroid.Text>
    </VoltraAndroid.Column>
  )
}
```

Example plugin config:

```json
{
  "expo": {
    "plugins": [
      [
        "@use-voltra/android-client",
        {
          "widgets": [
            {
              "id": "inbox_widget",
              "entry": "./widgets/android/inbox-widget.tsx",
              "displayName": "Inbox Widget",
              "description": "A Dynamic Widget with runtime props and live device state",
              "targetCellWidth": 2,
              "targetCellHeight": 2,
              "initialStatePath": "./widgets/android/inbox-widget.tsx",
              "appIntent": {
                "parameters": [
                  {
                    "name": "label",
                    "title": "Label",
                    "default": "Inbox"
                  }
                ]
              }
            }
          ]
        }
      ]
    ]
  }
}
```

After changing the plugin configuration, rebuild the native Android app. You also need a native rebuild after upgrading to a version of `@use-voltra/android-client` that introduces a new native API.

## Adapting to the widget's size

`env.widgetFamily` is the real size of the placed widget, and the widget renders again with the new size whenever the user resizes it, so you can derive the layout from it. For example, set the number of `LazyVerticalGrid` columns from the width:

```tsx
const [width] = env.widgetFamily.split('x').map(Number)
const columns = Math.min(5, Math.max(1, Math.floor(width / 90)))

return <VoltraAndroid.LazyVerticalGrid columns={columns}>{/* items */}</VoltraAndroid.LazyVerticalGrid>
```

A fixed grid supports 1 to 5 columns, so clamp the count. On Android 12 and newer, `columns={{ type: 'adaptive', minSize: 90 }}` fits as many columns as the width allows, without parsing `env.widgetFamily`. On Android 11 and older, an adaptive grid always gets 2 columns, so compute the count from the width as shown if you support those versions.

Launchers report widget sizes in dp, not grid cells, and cell size differs between launchers, so lay out by dp. See [Widget Sizing](/android/api/widget-sizing-and-previews#grid-cells-vs-density-independent-pixels-dp).

When the launcher reports more than one size for a placement (for example portrait and landscape), the widget renders once per size and the launcher picks which to show, so don't assume one render per placement.

The placeholder shown before the first on-device render is rendered at build time with `env.widgetFamily` set to `"200x200"`.

`env.isPreview` is always `false` on Android: the launcher's widget picker shows the preview image or layout you declare rather than drawing the widget. See [Widget Picker Previews](/android/api/widget-sizing-and-previews#widget-picker-previews).

## Update Dynamic Widget props

Call `updateAndroidDynamicWidget` from your app. The object is serialized, persisted, and passed as the first argument to the entry component on each subsequent render. The update re-renders every installed instance with the matching Dynamic Widget id.

```ts
import { updateAndroidDynamicWidget } from '@use-voltra/android-client'

await updateAndroidDynamicWidget('inbox_widget', {
  unreadCount: 7,
})
```

Dynamic Widget props must be JSON-serializable. You can use strings, numbers, booleans, `null`, arrays, and nested objects. Functions, `undefined`, `Date`, `BigInt`, and cyclic references are not supported.

Before the first call to `updateAndroidDynamicWidget`, the entry component receives `{}`. The latest props object is persisted by Dynamic Widget id, survives app process restarts, and is reused until a later call replaces it or the app's data is cleared.

:::caution[Choose the API by widget type]
`updateAndroidDynamicWidget` updates an entry-based Dynamic Widget by passing runtime props to its entry component. The legacy `updateAndroidWidget` API sends pre-rendered variant payloads to a payload-driven widget and cannot update an entry-based Dynamic Widget. Calling it on a Dynamic Widget now rejects with `VOLTRA_WIDGET_KIND_MISMATCH`, and `updateAndroidDynamicWidget` rejects the same way when called on a payload-driven widget.
:::

## Fetching props from a server

Props do not have to come from the app. Add a `serverUpdate` alongside `entry` and the widget fetches a JSON object on a schedule and renders it, without the app running:

```json
{
  "id": "portfolio",
  "entry": "./widgets/android/portfolio.tsx",
  "serverUpdate": {
    "url": "https://api.example.com/widgets/portfolio",
    "intervalMinutes": 30
  }
}
```

The response object becomes the same first argument `updateAndroidDynamicWidget` passes, so the entry component does not change. Because the server returns data rather than a rendered payload, the backend can be written in any language.

`updateAndroidDynamicWidget` keeps working on a server-driven widget — the next fetch simply overwrites what you wrote. See [Server-driven widgets](/android/development/server-driven-widgets) for the response contract, the `env.serverUpdate` fields, and how to take a widget over.

## Changing at known times

A Dynamic Widget is drawn when its props change, and server fetches are 15 minutes or more apart. When the props already say when the widget has to change, such as the next item of a schedule starting or a new day beginning, export `timeline` from the widget entry. It receives the current props and returns the times to draw the widget at, as `Date`s or epoch milliseconds:

```tsx
export function timeline(props: { departures?: { at: number }[] }): number[] {
  return (props.departures ?? []).map((departure) => departure.at)
}

export default function DeparturesWidget(props, env) {
  const now = env.date.valueOf()
  const next = props.departures?.find((departure) => departure.at > now)
  // ...
}
```

Voltra keeps one alarm per placement for the earliest future time. It is a non-waking, inexact `AlarmManager.RTC` alarm that needs no exact-alarm permission, so a redraw can run up to 10 minutes after the listed time, and a sleeping phone redraws when it wakes. `env.date` is when the redraw actually runs, not the listed time, so pick what to show from `env.date`. Each redraw sets the alarm for the next time. This works for every Dynamic Widget, with or without a `serverUpdate`, using the props it last received. Removing a placement cancels its alarm. A widget without a `timeline` export is drawn as before and pays nothing for the feature.

List the times at which the content actually changes, not one per minute: each one is a redraw, and the 10-minute window makes finer steps meaningless, so this does not suit a ticking countdown. Anything other than an array of `Date`s or epoch milliseconds throws and is logged, and the widget still renders without the extra times. Props arrive as JSON, so turn ISO date strings into `Date`s first, and filter out missing values before returning.

Android clears alarms on reboot and force-stop. After a reboot, Android asks every placed widget to update, which redraws it for the current time and sets the alarm again. After a force-stop, the widget keeps what it last drew until its next props update or fetch.

## Configure each placed widget separately

Every widget placed on the Home Screen has its own `appWidgetId`. Give one placement its own values and it renders them alone — the usual reason to place a widget twice, like one weather widget on London and another on New York. The widget code does not change: it still reads `env.configuration`, and now gets the values of the placement being drawn.

Three layers feed `env.configuration`, each hiding the same key in the one below it:

```
defaults (app.json)  <  widget-type values  <  instance values  →  env.configuration
```

Read the placements, then write to one of them:

```typescript
import {
  getActiveWidgets,
  setWidgetInstanceConfiguration,
  getWidgetInstanceConfiguration,
  clearWidgetInstanceConfiguration,
} from '@use-voltra/android-client'

const placements = await getActiveWidgets()
const weather = placements.filter(widget => widget.widgetType === 'weather')

if (weather.length > 0) {
  // One key at a time…
  await setWidgetInstanceConfiguration(weather[0].appWidgetId, 'city', 'London')

  // What this placement renders with, all three layers merged.
  const values = await getWidgetInstanceConfiguration(weather[0].appWidgetId)

  // Drop this placement's own values so it follows the widget-type ones again.
  await clearWidgetInstanceConfiguration(weather[0].appWidgetId)
}

if (weather.length > 1) {
  // Several keys at once, which costs one write and one re-render.
  await setWidgetInstanceConfiguration(weather[1].appWidgetId, {
    city: 'New York',
    units: 'fahrenheit',
  })
}
```

Values are strings, and only that placement re-renders.

### How the layers interact

`setWidgetConfiguration(widgetId, key, value)` still writes the widget-type value, which is what every placement without its own value for that key renders. A placement that has its own value keeps showing it, so a later type-level write does not visibly change it. `clearWidgetInstanceConfiguration` drops the placement's values and it follows the type-level ones again. `getWidgetConfiguration(widgetId)` reads the type-level layer — the defaults plus any type-level values — without any placement's own values.

### What happens to the values

Removing a widget from the Home Screen drops that placement's values, so adding the widget again starts from the widget-type values rather than inheriting the old placement's. When the launcher restores its layout from a backup and assigns new ids, each placement's values move with it, so a configured widget survives a device restore.

These APIs reject when the `appWidgetId` is not a placement of one of your own Dynamic Widgets: `VOLTRA_WIDGET_INSTANCE_NOT_FOUND` when nothing of yours is placed with that id, `VOLTRA_WIDGET_KIND_MISMATCH` when the placement is a payload-driven widget, and `VOLTRA_WIDGET_NOT_FOUND` when the widget id cannot be resolved. Nothing is stored unless the call succeeds.

### Choices the app sets at runtime

When a parameter's values come from the user's own data, like the teams they follow or the accounts they have, declare it in `appIntent.parameters` with `dynamicOptions: true` instead of `options`, and supply the choices from the app whenever they change:

```json
{
  "name": "team",
  "title": "Team",
  "dynamicOptions": true
}
```

```typescript
import { setWidgetParameterOptions, setWidgetInstanceConfiguration } from '@use-voltra/android-client'

await setWidgetParameterOptions('scores_widget', 'team', [
  { value: 'red', title: 'Red Lions' },
  { value: 'blue', title: 'Blue Hawks' },
])

// Pick one placement's value.
await setWidgetInstanceConfiguration(appWidgetId, 'team', 'blue')
```

A placement with no value, or whose value is no longer among the choices, renders with the first choice, and until the app sets choices `env.configuration.team` is `""`. Android has no native picker for these choices yet, so the app picks each placement's value with `setWidgetInstanceConfiguration`. `clearAndroidWidget` and `clearAllAndroidWidgets` remove the stored choices.

`setWidgetParameterOptions` rejects with `VOLTRA_WIDGET_NOT_FOUND` for an unknown widget, `VOLTRA_WIDGET_KIND_MISMATCH` for a payload-driven widget, and `VOLTRA_WIDGET_PARAMETER_NOT_DECLARED` for a parameter the widget does not declare with `dynamicOptions`. It throws for an option without a string `value` and `title`, or a `value` that is empty or listed twice. Nothing is stored unless the call succeeds.

### Let users configure from the Home Screen

Set `configurationScreen: true` on a widget to let users change a placement's values from the launcher on Android 12 and newer:

```json
{
  "id": "scores_widget",
  "entry": "./widgets/scores.tsx",
  "appIntent": {
    "parameters": [
      { "name": "team", "title": "Team", "dynamicOptions": true },
      {
        "name": "units",
        "title": "Units",
        "default": "metric",
        "options": [
          { "value": "metric", "title": "Metric" },
          { "value": "imperial", "title": "Imperial" }
        ]
      }
    ]
  },
  "configurationScreen": true
}
```

Touch and hold the placed widget, then tap **Reconfigure**. Voltra's screen lists every `appIntent` parameter with the value that placement shows now: `options` and `dynamicOptions` as a list to pick from, anything else as text. Tapping **OK** saves the values the user changed as that placement's own values, exactly like `setWidgetInstanceConfiguration`, and redraws it. A value left as it was is not saved, so the placement keeps following widget-type values for it. A `dynamicOptions` pick is always saved, because the value shown may be the first-choice fallback. **Cancel** leaves without saving. A `dynamicOptions` parameter without choices yet tells the user to open the app. Titles come from the same localized copy as iOS. That message is the one string not taken from `app.json`: Voltra ships it in English as `voltra_configure_no_choices`, and you translate it by defining the same string in your app's `res/values-<locale>/strings.xml`.

Adding the widget does not open the screen; the placement starts from the widget-type values. Below Android 12, launchers cannot skip or reopen a configuration screen, so Voltra does not offer it there and the app stays the only place to change a placement's values. A widget pinned with `requestPinAndroidWidget` also starts without it. `configurationScreen` needs `entry` and `appIntent.parameters`.

### Platform differences

On iOS the system Edit Widget sheet writes a placement's values, generated from the same `appIntent.parameters`, and the widget reads `env.configuration` exactly as it does here. On Android the app writes them, and on Android 12+ so does the configuration screen when the widget opts in.

## When a render fails

A render can fail at four points: loading the bundle (Metro unreachable or answering an error, or a missing baked asset), evaluating it, running your component, or turning its output into a widget. Voltra follows one rule with nothing to configure: loud in a debuggable build, graceful in release.

| Build   | What the widget shows                                                                                   |
| ------- | ------------------------------------------------------------------------------------------------------- |
| Debug   | The error view, even if the widget has rendered before                                                  |
| Release | The last render of that placement at that size that succeeded, else the `initialStatePath` view, else "Loading…" |

The error view is red and names the widget `id`, the stage (`bundle`, `evaluate`, `render` or `parse`), the error message and up to six stack frames from your code. A bundle Metro could not build shows Metro's own error, and an unreachable Metro names the host Voltra tried. Release builds never show it.

Tap the error view to retry. Voltra reloads the bundle from Metro, evaluates it again and redraws the tapped widget, so fixing your component or restarting Metro and tapping is enough. Retry does not refetch [server props](#fetching-props-from-a-server); the refresh button does that. Other placements of the same widget pick up the reloaded bundle the next time they render.

The last good render is stored per placement and size on the device, is dropped when the placement is removed or you call `clearAndroidWidget` or `clearAllAndroidWidgets`, and is not backed up. A size that has not rendered successfully yet shows the `initialStatePath` view, not another size's layout. A release widget can therefore show stale content without saying so.

Each failed render is also logged under the `VoltraDynamicWidget` tag, with the stack in debug builds:

```text
render failed widgetId=inbox appWidgetId=42 family=180x110 stage=render dev=true: TypeError: Cannot read property 'map' of undefined
```

A later success for the same placement and size logs `render recovered widgetId=inbox appWidgetId=42 family=180x110`. Your app is not told about failures yet.

## Runtime props and configuration are separate

Dynamic Widget props are app-owned state passed as the entry component's first argument. Configuration values are declared through `appIntent.parameters`, updated in-app with `setWidgetConfiguration` for every placement or `setWidgetInstanceConfiguration` for one, and read from `env.configuration`. Updating one does not replace the other.

## Localization

Pass `env.locale` and `env.hourCycle` to every `Intl` and `toLocale*` call, and pick a translation with `resolveLocale(env, messages)`. `Intl.PluralRules`, `Intl.RelativeTimeFormat`, `Intl.ListFormat` and `Intl.DisplayNames` are not available in Android widgets unless you add the polyfills. See [Localization](/android/development/localization) for the polyfills, every locale field, and how to let the app choose the widget language.

## Notes

- There is no `export` field in app.json for Dynamic Widgets.
- The default-exported Dynamic Widget function or component name does not need to match the widget `id`.
- Use a real device to verify release rendering.
- `initialStatePath` gives the Dynamic Widget a pre-rendered first view.
- To use Glance modifiers that `style` does not cover, such as `semantics` or `appWidgetBackground`, see [Native modifiers](/android/development/native-modifiers).
