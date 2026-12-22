import assert from 'node:assert/strict'
import fs from 'node:fs'
import { describe, test } from 'node:test'

import { __test__ } from './generated.ts'
import { dynamicWidgetParameterNames } from './plist.ts'

import type { DetectedIOSWidget } from './generated.ts'

// The module the widget extension can link is the one the VoltraWidget pod compiles to.
const widgetPodspec = fs.readFileSync(
  new URL('../../../../ios-client/ios/VoltraWidget.podspec', import.meta.url),
  'utf8'
)
const widgetModuleName = /s\.module_name\s*=\s*'([^']+)'/.exec(widgetPodspec)?.[1]
assert.ok(widgetModuleName, 'VoltraWidget.podspec has no module_name')

describe('generateWidgetBundleSwift', () => {
  test('imports the widget pod module, not the app-side VoltraRuntime', () => {
    const swift = __test__.generateWidgetBundleSwift([])

    assert.ok(swift.includes(`import ${widgetModuleName}`))
    assert.ok(!swift.includes('import VoltraRuntime'))
  })

  test('imports the widget pod module when widgets are configured too', () => {
    const widget: DetectedIOSWidget = {
      id: 'weather',
      displayName: 'Weather',
      description: 'Shows weather',
      supportedFamilies: ['systemSmall'],
      clientRendered: false,
    }

    const swift = __test__.generateWidgetBundleSwift([widget])

    assert.ok(swift.includes(`import ${widgetModuleName}`))
    assert.ok(!swift.includes('import VoltraRuntime'))
  })

  test('defaults the WidgetKit kind to the prefixed widget id', () => {
    const widget: DetectedIOSWidget = {
      id: 'weather',
      displayName: 'Weather',
      description: 'Shows weather',
      supportedFamilies: ['systemSmall'],
      clientRendered: false,
    }

    const swift = __test__.generateWidgetBundleSwift([widget])

    assert.ok(swift.includes('kind: "Voltra_Widget_weather"'))
  })

  test('uses the `kind` option as the WidgetKit kind when set', () => {
    // A widget migrated from a hand-written extension keeps the kind its placed instances use.
    const widget: DetectedIOSWidget = {
      id: 'streak',
      kind: 'StreakWidget',
      displayName: 'Streak',
      description: 'Your daily streak',
      supportedFamilies: ['systemSmall'],
      clientRendered: false,
    }

    const swift = __test__.generateWidgetBundleSwift([widget])

    assert.ok(swift.includes('kind: "StreakWidget"'))
    assert.ok(!swift.includes('Voltra_Widget_streak'))
  })
})

describe('localisation (ADR 0009)', () => {
  const configurable: DetectedIOSWidget = {
    id: 'weather',
    entry: './widgets/weather.tsx',
    displayName: { en: 'Weather', pl: 'Pogoda' },
    description: 'Forecast',
    supportedFamilies: ['systemSmall'],
    clientRendered: true,
    clientSourcePath: '/tmp/weather.tsx',
    appIntent: {
      parameters: [
        {
          name: 'units',
          title: { en: 'Units', pl: 'Jednostki' },
          default: 'imperial',
          options: [
            { value: 'metric', title: { en: 'Metric', pl: 'Metryczne' } },
            { value: 'imperial', title: 'Imperial' },
          ],
        },
        { name: 'city', title: 'City', default: 'Warsaw' },
      ],
    },
  }

  test('declares the app and widget languages, plus en', () => {
    assert.deepEqual(__test__.resolveExtensionLocalizations(['de'], [configurable]), ['de', 'en', 'pl'])
    assert.deepEqual(__test__.resolveExtensionLocalizations([], []), [])
  })

  test('uses a non-English development language for the declared set and the string fallback', async () => {
    assert.deepEqual(__test__.resolveExtensionLocalizations(['fr'], [], 'de'), ['de', 'fr'])

    const fs = await import('node:fs')
    const os = await import('node:os')
    const path = await import('node:path')
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'voltra-cli-devregion-'))
    try {
      await __test__.generateLocalizableStrings(root, path.join(root, 'Ext'), ['fr'], [configurable], 'pl')
      const french = fs.readFileSync(path.join(root, 'Ext', 'fr.lproj', 'Localizable.strings'), 'utf8')
      assert.ok(french.includes('"voltra_widget_weather_param_units_title" = "Jednostki";'))
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })

  test('keys locale-mapped sheet titles and emits an AppEnum for static options', () => {
    const swift = __test__.generateWidgetBundleSwift([configurable])

    assert.ok(swift.includes('static var title: LocalizedStringResource = "Configure Weather"'))
    assert.ok(swift.includes('enum VoltraWidget_weather_units_Option: String, AppEnum {'))
    assert.ok(swift.includes('.option0: "voltra_widget_weather_param_units_option_metric",'))
    assert.ok(swift.includes('.option1: "Imperial",'))
    assert.ok(
      swift.includes(
        '@Parameter(title: "voltra_widget_weather_param_units_title", default: .option1)\n  var units: VoltraWidget_weather_units_Option'
      )
    )
    assert.ok(swift.includes('@Parameter(title: "City", default: "Warsaw")\n  var city: String'))
    assert.ok(swift.includes('"units": configuration.units.rawValue'))
    assert.ok(swift.includes('configuration: ["units": "imperial", "city": "Warsaw"]'))
  })

  test('writes Localizable.strings with fallback for every declared language', async () => {
    const fs = await import('node:fs')
    const os = await import('node:os')
    const path = await import('node:path')
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'voltra-cli-l10n-'))
    try {
      const result = await __test__.generateLocalizableStrings(
        root,
        path.join(root, 'Ext'),
        ['en', 'fr', 'pl'],
        [configurable]
      )
      assert.deepEqual(result.files.sort(), [
        'Ext/en.lproj/Localizable.strings',
        'Ext/fr.lproj/Localizable.strings',
        'Ext/pl.lproj/Localizable.strings',
      ])
      const polish = fs.readFileSync(path.join(root, 'Ext', 'pl.lproj', 'Localizable.strings'), 'utf8')
      assert.ok(polish.includes('"voltra_widget_weather_param_units_title" = "Jednostki";'))
      const french = fs.readFileSync(path.join(root, 'Ext', 'fr.lproj', 'Localizable.strings'), 'utf8')
      assert.ok(french.includes('"voltra_widget_weather_param_units_title" = "Units";'))
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('Dynamic Widget retry button', () => {
  const plainClient: DetectedIOSWidget = {
    id: 'plain',
    entry: './widgets/plain.tsx',
    displayName: 'Plain',
    description: 'A Dynamic Widget',
    supportedFamilies: ['systemSmall'],
    clientRendered: true,
    clientSourcePath: '/tmp/plain.tsx',
  }
  const configurable: DetectedIOSWidget = {
    ...plainClient,
    id: 'configurable',
    appIntent: { parameters: [{ name: 'masjid', title: 'Masjid', dynamicOptions: true }] },
  }
  const server: DetectedIOSWidget = {
    id: 'weather',
    displayName: 'Weather',
    description: 'Shows weather',
    supportedFamilies: ['systemSmall'],
    clientRendered: false,
  }
  const count = (swift: string, needle: string) => swift.split(needle).length - 1

  test('generates the retry intent into the extension and passes it to the content view', () => {
    for (const widget of [plainClient, configurable]) {
      const swift = __test__.generateWidgetBundleSwift([widget])

      // The intent has to be defined in the extension target to be in its App Intents metadata.
      assert.ok(swift.includes('struct VoltraDynamicWidgetRetryIntent: AppIntent'))
      assert.ok(swift.includes('@available(iOS 17.0, *)\nstruct VoltraDynamicWidgetRetryIntent'))
      assert.ok(swift.includes('WidgetCenter.shared.reloadTimelines(ofKind: VoltraWidgetKind.kind(for: widgetId))'))
      assert.ok(swift.includes('let voltraDynamicWidgetRetryButton: VoltraDynamicWidgetRetryButton? = {'))
      assert.ok(swift.includes('retryButton: voltraDynamicWidgetRetryButton'))
    }
  })

  test('passes the retry button at every content view call site', () => {
    const swift = __test__.generateWidgetBundleSwift([plainClient, configurable])

    assert.equal(count(swift, 'VoltraClientWidgetContentView('), 2)
    assert.equal(count(swift, 'retryButton: voltraDynamicWidgetRetryButton'), 2)
  })

  test('imports AppIntents once for a Dynamic Widget, with or without an appIntent', () => {
    for (const widgets of [[plainClient], [configurable], [plainClient, configurable]]) {
      assert.equal(count(__test__.generateWidgetBundleSwift(widgets), 'import AppIntents'), 1)
    }
  })

  test('emits the helper once, after the widget structs', () => {
    const swift = __test__.generateWidgetBundleSwift([plainClient, configurable])

    assert.equal(count(swift, 'struct VoltraDynamicWidgetRetryIntent'), 1)
    assert.ok(
      swift.indexOf('struct VoltraDynamicWidgetRetryIntent') > swift.indexOf('struct VoltraWidget_configurable')
    )
  })

  test('does not generate the retry intent or the AppIntents import without a Dynamic Widget', () => {
    for (const widgets of [[], [server]]) {
      const swift = __test__.generateWidgetBundleSwift(widgets)

      assert.ok(!swift.includes('VoltraDynamicWidgetRetry'))
      assert.ok(!swift.includes('retryButton'))
      assert.ok(!swift.includes('import AppIntents'))
    }
  })
})

describe('dynamicOptions parameters', () => {
  const masjidTimes: DetectedIOSWidget = {
    id: 'masjid_times',
    entry: './widgets/masjid.tsx',
    displayName: 'Masjid times',
    description: 'Prayer times',
    supportedFamilies: ['systemSmall'],
    clientRendered: true,
    clientSourcePath: '/tmp/masjid.tsx',
    appIntent: { parameters: [{ name: 'masjid', title: 'Masjid', dynamicOptions: true }] },
  }

  test('turns dynamicOptions into an AppEntity whose query reads the choices the app set', () => {
    const swift = __test__.generateWidgetBundleSwift([masjidTimes])

    assert.ok(swift.includes('struct VoltraWidget_masjid_times_masjid_Choice: AppEntity {'))
    assert.ok(swift.includes('struct VoltraWidget_masjid_times_masjid_ChoiceQuery: EntityQuery {'))
    assert.ok(
      swift.includes('VoltraWidgetDefaults.widgetParameterOptions(widgetId: "masjid_times", parameter: "masjid")')
    )
    assert.ok(swift.includes('DisplayRepresentation(title: "\\(title)")'))
    assert.ok(swift.includes('static var typeDisplayRepresentation: TypeDisplayRepresentation = "Masjid"'))
    // No code default: the parameter is nil until picked, and falls back to the first choice.
    assert.match(swift, /@Parameter\(title: "Masjid"\)\s*var masjid: VoltraWidget_masjid_times_masjid_Choice\?/)
    assert.ok(
      swift.includes(
        '["masjid": (configuration.masjid?.id ?? VoltraWidget_masjid_times_masjid_ChoiceQuery().fallbackValue())]'
      )
    )
    assert.ok(swift.includes('configuration: ["masjid": ""])'))
    assert.ok(swift.includes('init(masjid: VoltraWidget_masjid_times_masjid_Choice?) {'))
  })

  test('writes a locale-mapped placeholder to Localizable.strings', async () => {
    const fs = await import('node:fs')
    const os = await import('node:os')
    const path = await import('node:path')
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'voltra-cli-placeholder-'))
    const placeholder = { en: 'Choose a masjid', pl: 'Wybierz meczet' }
    const widget = {
      ...masjidTimes,
      appIntent: { parameters: [{ name: 'masjid', title: 'Masjid', dynamicOptions: true, placeholder }] },
    }
    try {
      assert.deepEqual(__test__.resolveExtensionLocalizations([], [widget]), ['en', 'pl'])
      await __test__.generateLocalizableStrings(root, path.join(root, 'Ext'), ['en', 'pl'], [widget])
      const polish = fs.readFileSync(path.join(root, 'Ext', 'pl.lproj', 'Localizable.strings'), 'utf8')
      assert.ok(polish.includes('"voltra_widget_masjid_times_param_masjid_placeholder" = "Wybierz meczet";'))
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })

  test('keys a locale-mapped title and mixes with other parameters', () => {
    const swift = __test__.generateWidgetBundleSwift([
      {
        ...masjidTimes,
        appIntent: {
          parameters: [
            { name: 'masjid', title: { en: 'Masjid', pl: 'Meczet' }, dynamicOptions: true },
            { name: 'city', title: 'City', default: 'Warsaw' },
          ],
        },
      } as DetectedIOSWidget,
    ])

    assert.ok(swift.includes('TypeDisplayRepresentation = "voltra_widget_masjid_times_param_masjid_title"'))
    assert.ok(swift.includes('@Parameter(title: "voltra_widget_masjid_times_param_masjid_title")'))
    assert.ok(swift.includes('@Parameter(title: "City", default: "Warsaw")\n  var city: String'))
    assert.ok(swift.includes('"city": configuration.city'))
  })

  test('lists the dynamicOptions names per Dynamic Widget for Info.plist', () => {
    const widgets = [
      { id: 'masjid_times', entry: './m.tsx', appIntent: { parameters: [{ name: 'masjid', dynamicOptions: true }] } },
      {
        id: 'weather',
        entry: './w.tsx',
        appIntent: {
          parameters: [
            { name: 'units', options: [{ value: 'metric', title: 'Metric' }] },
            { name: 'city', default: 'Warsaw' },
          ],
        },
      },
      { id: 'legacy' },
    ] as unknown as Parameters<typeof dynamicWidgetParameterNames>[0]

    assert.deepEqual(dynamicWidgetParameterNames(widgets), { masjid_times: ['masjid'], weather: [] })
    assert.equal(dynamicWidgetParameterNames([{ id: 'legacy' }] as unknown as typeof widgets), undefined)
  })
})
