import fs from 'fs'
import path from 'path'

import { logger, widgetParameterOptionKey, widgetParameterTitleKey } from '@use-voltra/expo-plugin'

import type { AndroidWidgetConfig } from '../../types'
import { androidWidgetResourceId } from '../resourceName'

export interface GenerateConfigDefaultsOptions {
  widgets: AndroidWidgetConfig[]
  platformProjectRoot: string
}

/**
 * Emits the code-declared widget configuration defaults to
 * `assets/voltra/widget_config_defaults.json`, read at render time by VoltraConfigurationStore and
 * surfaced as `env.configuration` before the user configures anything (the Android equivalent of
 * iOS's `@Parameter(default:)`).
 *
 * Shape: `{ "<widgetId>": { "<paramName>": "<default>" } }`. Only parameters that declare a
 * `default` are emitted. No file is written when nothing declares defaults.
 *
 * Also emits `assets/voltra/widget_dynamic_parameters.json`, `{ "<widgetId>": ["<paramName>"] }`:
 * each widget's `dynamicOptions` parameters in declared order: the only parameters
 * resolved against stored choices, which read as `""` until the app sets them. Removed when nothing declares one.
 *
 * And `assets/voltra/widget_configuration_screens.json` for widgets with `configurationScreen`:
 * each `appIntent` parameter in declared order, with the `voltra_widgets.xml` string names of its
 * title and option titles, so the configuration activity needs no copy of the resource-name rules.
 * Removed when no widget opts in, together with its `res/raw/voltra_keep.xml`.
 */
export async function generateAndroidConfigDefaults(options: GenerateConfigDefaultsOptions): Promise<void> {
  const { widgets, platformProjectRoot } = options

  const defaults: Record<string, Record<string, string>> = {}
  const dynamicParameters: Record<string, string[]> = {}
  for (const widget of widgets) {
    const params = widget.appIntent?.parameters ?? []
    const widgetDefaults: Record<string, string> = {}
    for (const param of params) {
      if (typeof param.default === 'string') {
        widgetDefaults[param.name] = param.default
      }
    }
    if (Object.keys(widgetDefaults).length > 0) {
      defaults[widget.id] = widgetDefaults
    }
    const dynamicNames = params.filter((param) => param.dynamicOptions === true).map((param) => param.name)
    if (dynamicNames.length > 0) {
      dynamicParameters[widget.id] = dynamicNames
    }
  }

  const voltraAssetsDir = path.join(platformProjectRoot, 'app', 'src', 'main', 'assets', 'voltra')

  const screensPath = path.join(voltraAssetsDir, 'widget_configuration_screens.json')
  const screens = configurationScreens(widgets)
  if (Object.keys(screens).length > 0) {
    fs.mkdirSync(voltraAssetsDir, { recursive: true })
    fs.writeFileSync(screensPath, JSON.stringify(screens, null, 2))
  } else {
    // A stale file would keep offering a screen the app no longer declares.
    fs.rmSync(screensPath, { force: true })
  }
  writeConfigurationScreenKeepFile(platformProjectRoot, screens)
  const dynamicParametersPath = path.join(voltraAssetsDir, 'widget_dynamic_parameters.json')
  if (Object.keys(dynamicParameters).length > 0) {
    fs.mkdirSync(voltraAssetsDir, { recursive: true })
    fs.writeFileSync(dynamicParametersPath, JSON.stringify(dynamicParameters, null, 2))
  } else {
    // A stale list would keep blanking parameters the app no longer declares.
    fs.rmSync(dynamicParametersPath, { force: true })
  }

  if (Object.keys(defaults).length === 0) {
    return
  }

  fs.mkdirSync(voltraAssetsDir, { recursive: true })
  fs.writeFileSync(path.join(voltraAssetsDir, 'widget_config_defaults.json'), JSON.stringify(defaults, null, 2))

  logger.info(`Generated widget_config_defaults.json for ${Object.keys(defaults).length} widget(s)`)
}

interface ConfigurationScreenParameter {
  name: string
  /** String resource name of the title, when the parameter declares one. */
  title?: string
  /** Fixed choices, each with the string resource name of its title. */
  options?: { value: string; title: string }[]
  dynamicOptions?: true
}

function configurationScreens(widgets: AndroidWidgetConfig[]): Record<string, ConfigurationScreenParameter[]> {
  const screens: Record<string, ConfigurationScreenParameter[]> = {}
  for (const widget of widgets) {
    if (widget.configurationScreen !== true) continue
    screens[widget.id] = (widget.appIntent?.parameters ?? []).map((parameter) => ({
      name: parameter.name,
      ...(parameter.title !== undefined && {
        title: widgetParameterTitleKey(widget.id, parameter.name, androidWidgetResourceId),
      }),
      ...(parameter.options !== undefined && {
        options: parameter.options.map((option) => ({
          value: option.value,
          title: widgetParameterOptionKey(widget.id, parameter.name, option.value, androidWidgetResourceId),
        })),
      }),
      ...(parameter.dynamicOptions === true && { dynamicOptions: true as const }),
    }))
  }
  return screens
}

/**
 * The configuration activity looks its titles up by name, so resource shrinking sees no reference
 * to them and could strip them. `res/raw/voltra_keep.xml` keeps exactly the strings the screen reads.
 */
function writeConfigurationScreenKeepFile(
  platformProjectRoot: string,
  screens: Record<string, ConfigurationScreenParameter[]>
): void {
  const keepPath = path.join(platformProjectRoot, 'app', 'src', 'main', 'res', 'raw', 'voltra_keep.xml')
  const names = Object.values(screens).flatMap((parameters) =>
    parameters.flatMap((parameter) => [
      ...(parameter.title !== undefined ? [parameter.title] : []),
      ...(parameter.options ?? []).map((option) => option.title),
    ])
  )
  if (names.length === 0) {
    fs.rmSync(keepPath, { force: true })
    return
  }
  const keep = names.map((name) => `@string/${name}`).join(',')
  fs.mkdirSync(path.dirname(keepPath), { recursive: true })
  fs.writeFileSync(
    keepPath,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources xmlns:tools="http://schemas.android.com/tools"\n    tools:keep="${keep}" />\n`,
    'utf8'
  )
}
