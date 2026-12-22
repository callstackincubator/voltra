---
title: "Dynamic Widgets"
description: "Write iOS widgets whose entry component renders on the device and reacts to app-supplied props and device state such as color scheme and locale."
---

Dynamic Widgets run their entry component on-device and can react to both app-supplied runtime props and current device state on iOS. Declare a Dynamic Widget in the widget config (`app.json` with Expo, `voltra.config.ts` with the React Native CLI) with a stable `id` and an explicit `entry`, then default-export the Dynamic Widget from the `entry` file.

That means your Dynamic Widget can react to:

- `env.widgetFamily`
- `env.isPreview`, `true` when the widget is drawn in the widget gallery (see [Sample content in the widget gallery](#sample-content-in-the-widget-gallery))
- `env.colorScheme`
- `env.locale`, `env.preferredLanguages`, `env.hourCycle`, `env.timeZone` and the other [locale fields](/ios/development/localization)
- `env.widgetRenderingMode`
- `env.showsWidgetContainerBackground`
- `env.configuration` when you also add widget parameters

When you change the widget config, run Expo Prebuild or Voltra Apply so the updated widget configuration is available on device. If you change only the widget JS, reopen the app in development and the widget updates automatically.

## Set up Metro

Dynamic Widgets require `@use-voltra/metro` in the app project. Install it alongside the iOS packages:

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

1. Add an iOS widget declaration to the widget config with an `id`, an `entry`, and any widget metadata you need.
2. Default-export the widget function or component from the module named by `entry`.
3. Use `initialStatePath` if you want a pre-rendered first view.
4. Re-run Expo Prebuild or Voltra Apply after updating the widget config.
5. Keep iOS and Android widget declarations separate; the same `id` can exist on both platforms because each platform is configured separately.

```tsx
import { Voltra, type WidgetEnvironment } from '@use-voltra/ios'

type WeatherDynamicWidgetProps = {
  headline?: string
  unreadCount?: number
}

export default function WeatherDynamicWidget(
  props: WeatherDynamicWidgetProps = {},
  env: WidgetEnvironment = {} as WidgetEnvironment
) {
  const headline = props.headline ?? 'Weather update'
  const unreadCount = props.unreadCount ?? 0

  // Format with the user's locale, 12/24-hour setting and time zone.
  const renderedAt = (env.date ? new Date(env.date) : new Date()).toLocaleTimeString(env.locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: env.hourCycle,
    timeZone: env.timeZone,
  })

  return (
    <Voltra.VStack style={{ padding: 16, backgroundColor: '#111827' }}>
      <Voltra.Text style={{ color: 'white', fontSize: 18, fontWeight: '700' }}>
        {headline}
      </Voltra.Text>
      <Voltra.Text style={{ color: '#34D399', marginTop: 6 }}>{unreadCount} unread</Voltra.Text>
      <Voltra.Text style={{ color: '#9CA3AF', marginTop: 6 }}>
        Family: {env.widgetFamily}
      </Voltra.Text>
      <Voltra.Text style={{ color: '#9CA3AF' }}>
        Scheme: {env.colorScheme ?? 'light'}
      </Voltra.Text>
      <Voltra.Text style={{ color: '#9CA3AF' }}>
        Rendered: {renderedAt}
      </Voltra.Text>
    </Voltra.VStack>
  )
}
```

Example plugin config:

```json
{
  "expo": {
    "plugins": [
      [
        "@use-voltra/ios-client",
        {
          "groupIdentifier": "group.com.example.app",
          "widgets": [
            {
              "id": "weather_widget",
              "entry": "./widgets/ios/weather-widget.tsx",
              "displayName": "Weather Widget",
              "description": "A Dynamic Widget that reacts to live device state",
              "supportedFamilies": ["systemSmall", "systemMedium", "systemLarge"],
              "initialStatePath": "./widgets/ios/weather-widget.tsx"
            }
          ]
        }
      ]
    ]
  }
}
```

`groupIdentifier` is required when using runtime props because the app and WidgetKit extension exchange the latest props through the shared App Group. Environment-only Dynamic Widgets can omit it.

After changing the plugin configuration, rebuild the native iOS app. You also need a native rebuild after upgrading to a version of `@use-voltra/ios-client` that introduces a new native API.

## Update Dynamic Widget props

Call `updateDynamicWidget` from your app. The object is serialized, persisted, and passed as the first argument to the entry component on each subsequent render. The update re-renders every installed instance with the matching Dynamic Widget id.

```ts
import { updateDynamicWidget } from '@use-voltra/ios-client'

await updateDynamicWidget('weather_widget', {
  headline: 'Rain arriving soon',
  unreadCount: 2,
})
```

Dynamic Widget props must be JSON-serializable. You can use strings, numbers, booleans, `null`, arrays, and nested objects. Functions, `undefined`, `Date`, `BigInt`, and cyclic references are not supported.

Before the first call to `updateDynamicWidget`, the entry component receives `{}`. The latest props object is persisted by Dynamic Widget id, survives app process restarts, and is reused until a later call replaces it or the app's data is cleared.

:::caution[Choose the API by widget type]
`updateDynamicWidget` updates an entry-based Dynamic Widget by passing runtime props to its entry component. The legacy `updateWidget` API sends pre-rendered variant payloads to a payload-driven widget and cannot update an entry-based Dynamic Widget.
:::

## Fetching props from a server

Props do not have to come from the app. Add a `serverUpdate` alongside `entry` and the widget fetches a JSON object on a schedule and renders it, without the app running:

```json
{
  "id": "portfolio",
  "entry": "./widgets/ios/portfolio.tsx",
  "serverUpdate": {
    "url": "https://api.example.com/widgets/portfolio",
    "intervalMinutes": 30
  }
}
```

The response object becomes the same first argument `updateDynamicWidget` passes, so the entry component does not change. Because the server returns data rather than a rendered payload, the backend can be written in any language.

`updateDynamicWidget` keeps working on a server-driven widget — the next fetch simply overwrites what you wrote. See [Server-driven widgets](/ios/development/server-driven-widgets) for the response contract, the `env.serverUpdate` fields, and how to take a widget over.

## Changing at known times

A Dynamic Widget is drawn once per reload or fetch, and those are minutes to hours apart. When the props already say when the widget has to change, such as the next item of a schedule starting or a new day beginning, export `timeline` from the widget entry. It receives the current props and returns the times to draw the widget at, as `Date`s or epoch milliseconds:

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

Each future time becomes an entry in the widget's timeline, and the entry component is drawn with `env.date` set to that listed time, so pick what to show from `env.date` rather than from the clock. This works for every Dynamic Widget, with or without a `serverUpdate`. The next reload or fetch replaces the whole timeline with one built from the new props. A widget without a `timeline` export is drawn once per reload, as before, and pays nothing for the feature.

List the times at which the content actually changes, not one per minute: past times are ignored and at most 120 are kept, which keeps the timeline WidgetKit stores small, and the next reload builds a new one anyway. For a countdown or a clock, use [`Timer`](/ios/components/status#timer), which ticks on its own. Anything other than an array of `Date`s or epoch milliseconds throws and is logged, and the widget still renders without the extra times. Props arrive as JSON, so turn ISO date strings into `Date`s first, and filter out missing values before returning.

WidgetKit may render an upcoming entry ahead of its time. Such a render is not kept as the last good render, so a later render failure never falls back to content from the future.

## Sample content in the widget gallery

When someone browses the widget gallery, iOS draws your widget with `env.isPreview` set to `true`. Every placed widget is drawn with `false`. Use it to show sample content in the gallery instead of an empty state, for example on a widget whose props arrive from a server:

```tsx
export default function OrderWidget(props: OrderProps, env: WidgetEnvironment) {
  const order = props.order ?? (env.isPreview ? SAMPLE_ORDER : undefined)

  if (!order) {
    return <Voltra.Text>No active order</Voltra.Text>
  }

  return <Voltra.Text>{order.status}</Voltra.Text>
}
```

`env.isPreview` is not part of `env.configuration`, so a [server-driven widget](#fetching-props-from-a-server) never sends it to your server, and the gallery never fetches.

Until the gallery's render is ready, and if it fails in a release build, the gallery shows the placeholder instead: the view Voltra renders at build time by calling your entry with empty props, with `env.isPreview` set to `false`. That placeholder is also what a placed widget shows before its first render, so it cannot carry gallery-only content. A gallery render is never kept as the [last good render](#when-a-render-fails), so sample content never stands in for a placed widget's failed render.

## When a render fails

A render can fail at four points: loading the bundle (Metro unreachable or answering an error, or a missing baked asset), evaluating it, running your component, or turning its output into a widget. Voltra follows one rule with nothing to configure: loud in a debug build, graceful in release.

| Build   | What the widget shows                                                                                                  |
| ------- | ---------------------------------------------------------------------------------------------------------------------- |
| Debug   | The error view, even if the widget has rendered before                                                                 |
| Release | The last render of that widget, configuration, size and appearance that succeeded, else the `initialStatePath` view, else a spinner |

The error view is red and names the widget `id`, the stage (`bundle`, `evaluate`, `render` or `parse`), the error message and the first stack frames from your code (2 on a small widget, 3 on a medium one, 6 on a large one). A bundle Metro could not build shows Metro's own error, and an unreachable Metro names the host Voltra tried. Lock Screen widgets get a reduced view: an inline widget shows the `id` and stage, a rectangular one adds the message, and a circular one shows only the stage. Release builds never show it.

On iOS 17 and later, tap the error view to retry. Voltra reloads the widget's timeline, which fetches the bundle from Metro and evaluates it again, so fixing your component or restarting Metro and tapping is enough. Lock Screen widgets have no retry. Below iOS 17 the error view has no button; reload the widget instead. Retry does not refetch [server props](#fetching-props-from-a-server).

The last good render is stored in the App Group per widget, configuration, size and appearance (color scheme, rendering mode and whether the container background shows), so two placements configured differently, or the same one drawn light and dark, do not show each other's content. It is dropped when you call `clearWidget` or `clearAllWidgets`, or when the app finds on launch that the widget is no longer installed. A size or appearance that has not rendered successfully yet shows the `initialStatePath` view, not another one's layout. A placement whose configuration changed leaves its old file behind until then; each file is capped at 256 KB. A release widget can therefore show stale content without saying so.

Each failed render is also logged under the `widget` category of the `com.voltra` subsystem, with the stack in debug builds:

```text
[DynamicWidget] render failed widgetId=inbox family=systemMedium stage=render dev=true: TypeError: Cannot read property 'map' of undefined
```

A later success for the same widget, configuration, size and appearance logs `[DynamicWidget] render recovered widgetId=inbox family=systemMedium`. Your app is not told about failures yet.

## Runtime props and configuration are separate

Dynamic Widget props are app-owned state passed as the entry component's first argument. Configuration values are declared through `appIntent.parameters`, edited by the user in the native iOS Edit Widget sheet, and read from `env.configuration`. Updating runtime props does not replace configuration.

If you want user-editable values, add `appIntent` too. See [Configurable Widgets](/ios/development/configurable-widgets).

## Localization

Pass `env.locale` to every `Intl` and `toLocale*` call, and pick a translation with `resolveLocale(env, messages)`. See [Localization](/ios/development/localization) for every locale field, how to declare the languages your app supports, and how to let the app choose the widget language.

## Notes

- There is no `export` field in app.json for Dynamic Widgets.
- The default-exported function or component name does not need to match the widget `id`.
- Use a real device to verify release rendering.
- `initialStatePath` gives the widget a pre-rendered first view.
- To use SwiftUI modifiers that `style` does not cover, such as `widgetURL` or `containerBackground`, see [Native modifiers](/ios/development/native-modifiers).
