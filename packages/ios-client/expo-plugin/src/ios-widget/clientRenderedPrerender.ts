import {
  createPrerenderWidgetModuleLoader,
  logger,
  resolveInstalledPackageVersion,
  type PrerenderedWidgetStates,
} from '@use-voltra/expo-plugin'

import type { DetectedIOSWidget } from './clientRendered'

/**
 * Initial-state prerender for Dynamic Widgets.
 *
 * For widgets with `initialStatePath`, the existing `prerenderWidgetState` in
 * @use-voltra/expo-plugin loads the file and reads `exports.default` (a `WidgetVariants`
 * object), then runs it through the multi-family `renderWidgetToString` to produce a
 * per-family JSON payload that the runtime's `selectContentForFamily` will pick from.
 *
 * Dynamic Widgets work differently: the module referenced by `entry` default-exports a
 * function or component, and the runtime calls it per-render with real env values. For the
 * WidgetKit placeholder (`Provider.placeholder` and the widget gallery preview) ONE
 * pre-rendered JSON entry is needed to display before any Metro fetch completes. That's
 * generated here by calling the entry default export at prebuild with empty props + a
 * minimal env, storing the compact `{t, c, p}` JSON in the existing `voltra_initial_states.json`.
 *
 * The placeholder's env values are fixed (`widgetFamily: 'systemMedium'`,
 * `colorScheme: 'light'`, etc.) and may not match what the user actually sees the moment
 * they add the widget — but the first real timeline tick replaces this entry within
 * milliseconds, so the brief mismatch is invisible in practice.
 */

/** Locale key used for non-localized prerendered states (mirrors prerender.ts behavior). */
const SINGLE_LOCALE_KEY = '__default'

/**
 * Default env passed to Dynamic Widgets at prebuild for the placeholder render. Fields
 * mirror `WidgetEnvironment` from packages/core/src/widget-environment.ts so the widget
 * function sees the same shape it gets at runtime.
 */
function buildPlaceholderEnv(voltraVersion: string): Record<string, unknown> {
  return {
    date: Date.now(),
    widgetFamily: 'systemMedium',
    isPreview: false,
    colorScheme: 'light',
    locale: 'en-US',
    preferredLanguages: ['en-US'],
    layoutDirection: 'ltr',
    hourCycle: 'h12',
    timeZone: 'UTC',
    widgetRenderingMode: 'fullColor',
    showsWidgetContainerBackground: true,
    configuration: undefined,
    build: {
      isDev: false,
      metroUrl: null,
      appVersion: 'unknown',
      voltraVersion,
    },
  }
}

/**
 * Prerender placeholder JSON for every Dynamic Widget. Returns a map shaped
 * identically to `prerenderWidgetState`'s output so the two can be merged before
 * generating `VoltraWidgetInitialStates.swift`.
 */
export async function prerenderClientRenderedWidgets(
  widgets: DetectedIOSWidget[],
  projectRoot: string
): Promise<PrerenderedWidgetStates> {
  const results: PrerenderedWidgetStates = new Map()

  const clientWidgets = widgets.filter(
    (w): w is Extract<DetectedIOSWidget, { clientRendered: true }> => w.clientRendered
  )
  if (clientWidgets.length === 0) {
    return results
  }

  // Lazy-loaded so server-only projects never pull in @use-voltra/ios. The renderer
  // is iOS-specific by design — the Android counterpart will use the same shape via
  // @use-voltra/android in a future phase.
  const iosModuleId = '@use-voltra/ios'
  const { renderVoltraVariantToJson } = (await import(iosModuleId)) as {
    renderVoltraVariantToJson: (element: unknown) => unknown
  }

  const placeholderEnv = buildPlaceholderEnv(resolveInstalledPackageVersion(projectRoot, '@use-voltra/ios-client'))
  const loader = createPrerenderWidgetModuleLoader(projectRoot, 'ios')

  for (const widget of clientWidgets) {
    try {
      const widgetFn = loader.loadDefaultExport(widget.clientSourcePath)
      if (typeof widgetFn !== 'function') {
        throw new Error(
          `Expected the entry module at ${widget.clientSourcePath} to default-export a function or component.`
        )
      }

      const element = widgetFn({}, placeholderEnv)
      const json = renderVoltraVariantToJson(element)
      const jsonString = JSON.stringify(json)
      results.set(widget.id, new Map([[SINGLE_LOCALE_KEY, jsonString]]))
    } catch (error) {
      throw new Error(
        `Failed to prerender Dynamic Widget "${widget.id}": ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  logger.info(`Prerendered ${clientWidgets.length} Dynamic Widget placeholder(s)`)
  return results
}
