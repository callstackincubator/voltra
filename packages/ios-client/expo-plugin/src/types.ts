import type { ConfigPlugin } from '@expo/config-plugins'

import type {
  DynamicLiveActivityEntryConfig,
  DynamicWidgetEntryConfig,
  WidgetConfigurationOption,
  WidgetInitialStatePath,
  WidgetLabel,
} from '@use-voltra/expo-plugin'

/**
 * Supported iOS Home Screen widget size families.
 */
export type IOSWidgetFamily =
  | 'systemSmall'
  | 'systemMedium'
  | 'systemLarge'
  | 'systemExtraLarge'
  | 'accessoryCircular'
  | 'accessoryRectangular'
  | 'accessoryInline'

/**
 * A single user-configurable parameter exposed via AppIntent (the native "Edit Widget" sheet).
 */
export interface AppIntentParameter {
  /** Swift property name + the key under `env.configuration`. */
  name: string
  /**
   * Label shown in the widget configuration sheet: a plain string, or a locale map
   * (`{ "en": "Units", "pl": "Jednostki" }`) written to the extension's `Localizable.strings`.
   */
  title: WidgetLabel
  /** Default value used before the user configures the widget (the "from code" default). Must be
   * one of `options[].value` when `options` is set. */
  default?: string
  /**
   * Fixed values the user picks from. The sheet shows a picker with each option's (localisable)
   * `title` instead of a free-text field; `env.configuration` receives the option's `value`.
   */
  options?: WidgetConfigurationOption[]
  /**
   * The app sets the values to pick from at runtime with `setWidgetParameterOptions`, in place of
   * `options`. The first one is the default, so a `default` cannot be declared alongside it.
   */
  dynamicOptions?: boolean
  /**
   * What the Edit Widget sheet shows as a `dynamicOptions` parameter's value while nothing is
   * picked, as a plain string or a locale map. Without it, iOS shows the `title` there too. The
   * widget still gets the first choice in `env.configuration`.
   */
  placeholder?: WidgetLabel
  /**
   * Swift type name of the `AppEntity` generated for a `dynamicOptions` parameter. Defaults to
   * `VoltraWidget_<id>_<name>_Choice`. iOS saves a placed widget's choice under this name, so naming
   * it after the entity of a widget the app shipped before Voltra keeps those choices.
   */
  entityName?: string
}

/**
 * AppIntent configuration for a user-configurable widget (iOS 17+).
 */
export interface IOSWidgetAppIntentConfig {
  /**
   * Swift type name of the generated `WidgetConfigurationIntent`. Defaults to
   * `VoltraWidget_<id>_Intent`. iOS saves a placed widget's configuration under this name, so naming
   * it after the intent of a widget the app shipped before Voltra keeps those configurations. Widgets
   * that use the same name share one intent, so they must declare the same parameters.
   */
  intentName?: string
  /** Parameters the user can edit via "Edit Widget"; surfaced as `env.configuration`. */
  parameters: AppIntentParameter[]
}

/**
 * Configuration for a single iOS home screen widget.
 *
 * `entry` is required only for Dynamic Widgets. Widgets without `entry` remain server-rendered /
 * server-updated legacy widgets and are excluded from the Dynamic Widgets manifest.
 */
export interface IOSWidgetConfig extends DynamicWidgetEntryConfig {
  /**
   * Unique identifier for the widget (used in the JS API and, unless `kind` is set, as the widget kind)
   */
  id: string
  /**
   * WidgetKit `kind` of the generated widget. Defaults to `Voltra_Widget_<id>`.
   * Pin it to the kind of a pre-Voltra widget so already placed instances survive the migration
   * (WidgetKit identifies a placed widget by extension bundle id + kind).
   */
  kind?: string
  displayName: WidgetLabel
  description: WidgetLabel
  /** @default ['systemSmall', 'systemMedium', 'systemLarge'] */
  supportedFamilies?: IOSWidgetFamily[]
  initialStatePath?: WidgetInitialStatePath
  serverUpdate?: IOSWidgetServerUpdateConfig
  /**
   * AppIntent configuration (iOS 17+). When set on a Dynamic Widget, the plugin generates
   * an `AppIntentConfiguration` so users configure parameters via the native "Edit Widget" sheet;
   * defaults come from `parameters[].default`, and the configured values are passed into the
   * widget's `env.configuration` on each render.
   */
  appIntent?: IOSWidgetAppIntentConfig
}

/**
 * A Dynamic Live Activity bundled with the app.
 * @experimental
 */
export interface IOSDynamicLiveActivityConfig extends DynamicLiveActivityEntryConfig {}

/**
 * Server-driven iOS widget updates (WidgetKit background refresh).
 */
export interface IOSWidgetServerUpdateConfig {
  /**
   * Server endpoint that returns widget state updates. Omit it to mark the widget
   * server-driven and supply the URL at runtime with `setWidgetServerUpdate`.
   */
  url?: string
  /** @default 15, or 15 when the widget has an `entry` */
  intervalMinutes?: number
  /** @default false */
  refresh?: boolean
}

/**
 * Files in the widget extension target (Xcode build phases / groups).
 */
export interface IOSWidgetExtensionFiles {
  swiftFiles: string[]
  entitlementFiles: string[]
  plistFiles: string[]
  assetDirectories: string[]
  intentFiles: string[]
  /** Paths relative to the widget extension root (e.g. en.lproj/VoltraWidgets.strings) */
  localizedStringResources: string[]
}

/**
 * Options for `@use-voltra/ios-client` Expo config plugin.
 */
export interface IOSConfigPluginProps {
  enablePushNotifications?: boolean
  groupIdentifier?: string
  widgets?: IOSWidgetConfig[]
  /** @experimental Dynamic Live Activities rendered from bundled JavaScript entries. */
  liveActivities?: IOSDynamicLiveActivityConfig[]
  deploymentTarget?: string
  targetName?: string
  fonts?: string[]
  keychainGroup?: string
}

export type VoltraIosConfigPlugin = ConfigPlugin<IOSConfigPluginProps | undefined>

export interface IOSMainAppPluginProps {
  groupIdentifier?: string
  widgetIds?: string[]
  widgets?: IOSWidgetConfig[]
  keychainGroup?: string
}

export interface IOSWidgetExtensionPluginProps {
  targetName: string
  bundleIdentifier: string
  deploymentTarget: string
  widgets?: IOSWidgetConfig[]
  liveActivities?: IOSDynamicLiveActivityConfig[]
  groupIdentifier?: string
  keychainGroup?: string
  fonts?: string[]
  version: string
  buildNumber: string
}
