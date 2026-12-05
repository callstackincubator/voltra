import { ConfigPlugin, withInfoPlist } from '@expo/config-plugins'

import { widgetKindOverrides } from '../constants'
import type { IOSWidgetConfig } from '../types'
import { resolveIOSWidgetServerUpdate } from './serverUpdate'

export interface ConfigureInfoPlistProps {
  groupIdentifier?: string
  widgetIds?: string[]
  widgets?: IOSWidgetConfig[]
  keychainGroup?: string
  voltraVersion: string
}

/**
 * Configures main app Info.plist for Live Activities and widgets.
 *
 * This adds:
 * - NSSupportsLiveActivities: Enables Live Activities support
 * - Voltra_AppGroupIdentifier: App group ID for widget communication (if provided)
 * - Voltra_WidgetIds: Array of widget IDs for native module access (if provided)
 * - Voltra_WidgetKinds: Map of widget IDs to custom WidgetKit kinds (if any widget sets `kind`)
 * - Voltra_WidgetServerUrls: Map of widget IDs to server URLs (if any widgets have serverUpdate)
 * - Voltra_WidgetServerIntervals: Map of widget IDs to update intervals (if any widgets have serverUpdate)
 * - Voltra_KeychainGroup: Keychain access group for shared credentials (if provided)
 */
export const configureInfoPlist: ConfigPlugin<ConfigureInfoPlistProps> = (config, props) => {
  return withInfoPlist(config, (mod) => {
    mod.modResults.NSSupportsLiveActivities = true
    mod.modResults.NSSupportsLiveActivitiesFrequentUpdates = false
    mod.modResults.Voltra_Version = props.voltraVersion

    // Only add group identifier if provided
    if (props.groupIdentifier) {
      mod.modResults.Voltra_AppGroupIdentifier = props.groupIdentifier
    }

    // Store widget IDs in Info.plist for native module to access
    if (props.widgetIds && props.widgetIds.length > 0) {
      mod.modResults.Voltra_WidgetIds = props.widgetIds
    }

    // Store custom widget kinds so native code can map ids to kinds and back. A prebuild over an
    // existing ios/ directory keeps whatever the plist already holds, so a `kind` that was removed
    // from the config has to be deleted here or the widget would keep a kind nobody configured.
    const widgetKinds = widgetKindOverrides(props.widgets)
    if (widgetKinds) {
      mod.modResults.Voltra_WidgetKinds = widgetKinds
    } else {
      delete mod.modResults.Voltra_WidgetKinds
    }

    // Every Dynamic Widget with its dynamicOptions parameter names, so setWidgetParameterOptions can
    // reject an unknown widget, a payload widget or an undeclared parameter before storing anything.
    const dynamicWidgetParameters = dynamicWidgetParameterNames(props.widgets)
    if (dynamicWidgetParameters) {
      mod.modResults.Voltra_DynamicWidgetParameters = dynamicWidgetParameters
    } else {
      delete mod.modResults.Voltra_DynamicWidgetParameters
    }

    // Parameters that name their entity store their choices once for it, and every widget that
    // declares the entity shows them.
    const parameterEntities = dynamicWidgetParameterEntities(props.widgets)
    if (parameterEntities) {
      mod.modResults.Voltra_DynamicWidgetParameterEntities = parameterEntities
    } else {
      delete mod.modResults.Voltra_DynamicWidgetParameterEntities
    }

    // Configure server update URLs and intervals for widgets
    if (props.widgets && props.widgets.length > 0) {
      const serverUrls: Record<string, string> = {}
      const serverIntervals: Record<string, number> = {}

      for (const widget of props.widgets) {
        const serverUpdate = resolveIOSWidgetServerUpdate(widget)

        if (!serverUpdate) {
          continue
        }

        // Every server-driven widget gets an interval, so this dictionary's keys are the set of
        // server-driven widget ids the runtime settings store validates against. A URL is written
        // only when app.json set one; otherwise the app supplies it with setWidgetServerUpdate.
        serverIntervals[widget.id] = serverUpdate.intervalMinutes

        if (serverUpdate.url !== undefined) {
          serverUrls[widget.id] = serverUpdate.url
        }
      }

      if (Object.keys(serverIntervals).length > 0) {
        mod.modResults.Voltra_WidgetServerIntervals = serverIntervals
      }

      if (Object.keys(serverUrls).length > 0) {
        mod.modResults.Voltra_WidgetServerUrls = serverUrls
      }
    }

    // Store Keychain group identifier for shared credential access
    if (props.keychainGroup) {
      mod.modResults.Voltra_KeychainGroup = props.keychainGroup
    }

    return mod
  })
}

/** `{ widgetId: [dynamicOptions parameter names] }` for every widget with an `entry`, or undefined. */
export function dynamicWidgetParameterNames(
  widgets: IOSWidgetConfig[] | undefined
): Record<string, string[]> | undefined {
  const dynamicWidgets = (widgets ?? []).filter((widget) => widget.entry !== undefined)
  if (dynamicWidgets.length === 0) {
    return undefined
  }
  return Object.fromEntries(
    dynamicWidgets.map((widget) => [
      widget.id,
      (widget.appIntent?.parameters ?? []).filter((p) => p.dynamicOptions === true).map((p) => p.name),
    ])
  )
}

/** `{ widgetId: { parameter: entityName } }` for `dynamicOptions` parameters with an `entityName`, or undefined. */
export function dynamicWidgetParameterEntities(
  widgets: IOSWidgetConfig[] | undefined
): Record<string, Record<string, string>> | undefined {
  const entities: Record<string, Record<string, string>> = {}
  for (const widget of widgets ?? []) {
    for (const { name, dynamicOptions, entityName } of widget.appIntent?.parameters ?? []) {
      if (widget.entry !== undefined && dynamicOptions === true && entityName !== undefined) {
        entities[widget.id] = { ...entities[widget.id], [name]: entityName }
      }
    }
  }
  return Object.keys(entities).length > 0 ? entities : undefined
}
