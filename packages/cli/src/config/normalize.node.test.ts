import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { normalizeVoltraConfig, VoltraConfigNormalizationError } from './normalize.ts'

import type { AndroidWidgetConfig, IOSWidgetConfig } from './types.ts'

function normalizeWidgets(widgets: IOSWidgetConfig[]) {
  return normalizeVoltraConfig({
    config: { ios: { widgets } },
    configDir: process.cwd(),
  })
}

const streak: IOSWidgetConfig = { id: 'streak', displayName: 'Streak', description: 'Your daily streak' }
const weather: IOSWidgetConfig = { id: 'weather', displayName: 'Weather', description: 'Shows weather' }

describe('ios widget kind', () => {
  test('accepts a custom kind', () => {
    const config = normalizeWidgets([{ ...streak, kind: 'StreakWidget' }])

    assert.equal(config.ios?.widgets[0]?.kind, 'StreakWidget')
  })

  test('leaves the kind unset when the config does not pin one', () => {
    const config = normalizeWidgets([streak])

    assert.equal(config.ios?.widgets[0]?.kind, undefined)
  })

  test('rejects an empty kind', () => {
    assert.throws(
      () => normalizeWidgets([{ ...streak, kind: '' }]),
      (error: unknown) =>
        error instanceof VoltraConfigNormalizationError && /ios\.widgets\[streak\]\.kind/.test(error.message)
    )
  })

  test('rejects two widgets sharing a kind', () => {
    assert.throws(
      () =>
        normalizeWidgets([
          { ...streak, kind: 'Widgets' },
          { ...weather, kind: 'Widgets' },
        ]),
      (error: unknown) =>
        error instanceof VoltraConfigNormalizationError && /Duplicate ios widget kind 'Widgets'/.test(error.message)
    )
  })

  test('rejects a custom kind that collides with another widget default kind', () => {
    // `weather` would answer to `Voltra_Widget_weather` too, so both would fight over the same
    // placed instances.
    assert.throws(
      () => normalizeWidgets([{ ...streak, kind: 'Voltra_Widget_weather' }, weather]),
      (error: unknown) =>
        error instanceof VoltraConfigNormalizationError &&
        /Duplicate ios widget kind 'Voltra_Widget_weather'/.test(error.message)
    )
  })
})

describe('appIntent without an entry', () => {
  const parameters = [{ name: 'city', title: 'City', default: 'Seul' }]

  const androidWeather: AndroidWidgetConfig = {
    id: 'weather_widget',
    displayName: 'Weather Widget',
    description: 'Test Weather component',
    targetCellWidth: 3,
    targetCellHeight: 2,
  }

  function normalizeAndroidWidgets(widgets: AndroidWidgetConfig[]) {
    return normalizeVoltraConfig({
      config: { android: { widgets } },
      configDir: process.cwd(),
    })
  }

  test('warns that android appIntent needs an entry', () => {
    const config = normalizeAndroidWidgets([{ ...androidWeather, appIntent: { parameters } }])

    assert.match(config.warnings?.join('\n') ?? '', /android\.widgets\[weather_widget\]\.appIntent is ignored/)
    assert.match(config.warnings?.join('\n') ?? '', /'entry'/)
  })

  test('warns that ios appIntent needs an entry', () => {
    const config = normalizeWidgets([{ ...weather, appIntent: { parameters } }])

    assert.match(config.warnings?.join('\n') ?? '', /ios\.widgets\[weather\]\.appIntent is ignored/)
  })

  test('stays quiet when the widget has an entry', () => {
    const config = normalizeWidgets([{ ...weather, entry: './widgets/weather.tsx', appIntent: { parameters } }])

    assert.deepEqual(config.warnings, [])
  })

  test('stays quiet for an appIntent that declares no parameters', () => {
    const config = normalizeWidgets([{ ...weather, appIntent: { parameters: [] } }])

    assert.deepEqual(config.warnings, [])
  })
})

describe('appIntent dynamicOptions', () => {
  const androidScores = (parameter: object): AndroidWidgetConfig =>
    ({
      id: 'scores',
      displayName: 'Scores',
      description: 'Team scores',
      targetCellWidth: 2,
      targetCellHeight: 2,
      entry: './widgets/scores.tsx',
      appIntent: { parameters: [parameter] },
    } as AndroidWidgetConfig)

  const normalizeAndroid = (parameter: object) =>
    normalizeVoltraConfig({ config: { android: { widgets: [androidScores(parameter)] } }, configDir: process.cwd() })

  const normalizeIOS = (parameter: object) =>
    normalizeWidgets([
      { ...weather, entry: './widgets/weather.tsx', appIntent: { parameters: [parameter] } } as IOSWidgetConfig,
    ])

  function isError(pattern: RegExp) {
    return (error: unknown) => error instanceof VoltraConfigNormalizationError && pattern.test(error.message)
  }

  test('passes dynamicOptions through on ios', () => {
    const config = normalizeIOS({ name: 'team', title: 'Team', dynamicOptions: true })

    assert.deepEqual(config.ios?.widgets[0]?.appIntent?.parameters, [
      { name: 'team', title: 'Team', default: undefined, dynamicOptions: true },
    ])
  })

  test('passes dynamicOptions through on android', () => {
    const config = normalizeAndroid({ name: 'team', title: 'Team', dynamicOptions: true })

    assert.deepEqual(config.android?.widgets[0]?.appIntent?.parameters, [
      { name: 'team', title: 'Team', default: undefined, dynamicOptions: true },
    ])
  })

  test('leaves dynamicOptions off when it is false or unset', () => {
    const config = normalizeIOS({ name: 'team', title: 'Team', dynamicOptions: false })

    assert.ok(!('dynamicOptions' in (config.ios?.widgets[0]?.appIntent?.parameters[0] ?? {})))
  })

  test('rejects a dynamicOptions that is not a boolean', () => {
    const pattern = /appIntent\.parameters\[0\]\.dynamicOptions must be a boolean/
    assert.throws(() => normalizeIOS({ name: 'team', title: 'Team', dynamicOptions: 'yes' }), isError(pattern))
    assert.throws(() => normalizeAndroid({ name: 'team', dynamicOptions: 1 }), isError(pattern))
  })

  test('passes a placeholder through on ios, and rejects one without dynamicOptions', () => {
    const placeholder = { en: 'Choose a team', pl: 'Wybierz drużynę' }
    const config = normalizeIOS({ name: 'team', title: 'Team', dynamicOptions: true, placeholder })

    assert.deepEqual(config.ios?.widgets[0]?.appIntent?.parameters[0]?.placeholder, placeholder)
    assert.throws(
      () => normalizeIOS({ name: 'team', title: 'Team', placeholder: 'Choose a team' }),
      isError(/appIntent\.parameters\[0\]\.placeholder needs dynamicOptions/)
    )
    assert.throws(
      () => normalizeIOS({ name: 'team', title: 'Team', dynamicOptions: true, placeholder: '' }),
      isError(/placeholder/)
    )
  })

  test('rejects dynamicOptions together with options or a default', () => {
    const pattern = /has dynamicOptions, so it cannot also declare options or a default/
    const options = [{ value: 'a', title: 'A' }]

    assert.throws(() => normalizeIOS({ name: 'team', title: 'Team', dynamicOptions: true, options }), isError(pattern))
    assert.throws(
      () => normalizeIOS({ name: 'team', title: 'Team', dynamicOptions: true, default: 'a' }),
      isError(pattern)
    )
    assert.throws(() => normalizeAndroid({ name: 'team', dynamicOptions: true, options }), isError(pattern))
    assert.throws(() => normalizeAndroid({ name: 'team', dynamicOptions: true, default: 'a' }), isError(pattern))
  })
})

describe('android configurationScreen', () => {
  const scores = (overrides: object = {}) =>
    ({
      id: 'scores',
      displayName: 'Scores',
      description: 'Team scores',
      targetCellWidth: 2,
      targetCellHeight: 2,
      entry: './widgets/scores.tsx',
      appIntent: { parameters: [{ name: 'team' }] },
      configurationScreen: true,
      ...overrides,
    } as AndroidWidgetConfig)

  const normalize = (widget: AndroidWidgetConfig) =>
    normalizeVoltraConfig({ config: { android: { widgets: [widget] } }, configDir: process.cwd() })

  const rejects = (widget: AndroidWidgetConfig, pattern: RegExp) =>
    assert.throws(
      () => normalize(widget),
      (error: unknown) => error instanceof VoltraConfigNormalizationError && pattern.test(error.message)
    )

  test('passes configurationScreen through', () => {
    assert.equal(normalize(scores()).android?.widgets[0]?.configurationScreen, true)
    assert.equal(normalize(scores({ configurationScreen: false })).android?.widgets[0]?.configurationScreen, false)
  })

  test('rejects a configurationScreen that is not a boolean', () => {
    rejects(scores({ configurationScreen: 'yes' }), /android\.widgets\[scores\]\.configurationScreen must be a boolean/)
  })

  test('needs an entry', () => {
    rejects(scores({ entry: undefined }), /configurationScreen needs a Dynamic Widget \(entry\)/)
  })

  test('needs appIntent parameters', () => {
    rejects(scores({ appIntent: undefined }), /configurationScreen needs a Dynamic Widget/)
    rejects(scores({ appIntent: { parameters: [] } }), /configurationScreen needs a Dynamic Widget/)
  })

  test('does not check the entry or parameters when it is false', () => {
    normalize(scores({ configurationScreen: false, entry: undefined, appIntent: undefined }))
  })
})

describe('appIntent intentName and entityName', () => {
  // Not in the CLI's config types: Voltra Apply generates its own type names.
  function rejects(appIntent: unknown, key: string) {
    assert.throws(
      () => normalizeWidgets([{ ...weather, entry: './widgets/weather.tsx', appIntent } as unknown as IOSWidgetConfig]),
      (error: unknown) =>
        error instanceof VoltraConfigNormalizationError &&
        error.message.includes(`${key} is supported with Expo prebuild only`)
    )
  }

  test('rejects intentName', () => {
    rejects({ intentName: 'SelectTeamIntent', parameters: [{ name: 'team', title: 'Team' }] }, 'appIntent.intentName')
  })

  test('rejects entityName', () => {
    rejects({ parameters: [{ name: 'team', title: 'Team', entityName: 'Team' }] }, 'appIntent.parameters[0].entityName')
  })
})
