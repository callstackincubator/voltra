import { __test__ as cli } from '../../../../../cli/src/platforms/ios/generated'
import type { DetectedIOSWidget } from '../../../../../cli/src/platforms/ios/generated'
import { __test__ as plugin } from './swift'

// `voltra apply` and the Expo config plugin each generate VoltraWidgetBundle.swift. Comments and
// indentation differ by design, but the Swift itself must not drift between the two.
const code = (swift: string) =>
  swift
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('//'))

type Extra = Partial<Pick<DetectedIOSWidget, 'kind' | 'displayName' | 'serverUpdate' | 'appIntent'>>

const serverRendered = (id: string, extra: Extra = {}): DetectedIOSWidget => ({
  id,
  displayName: id,
  description: id,
  supportedFamilies: ['systemSmall'],
  clientRendered: false,
  ...extra,
})

const dynamic = (id: string, extra: Extra = {}): DetectedIOSWidget => ({
  id,
  entry: `./${id}.tsx`,
  displayName: id,
  description: id,
  supportedFamilies: ['systemSmall'],
  clientRendered: true,
  clientSourcePath: `/tmp/${id}.tsx`,
  ...extra,
})

const serverUpdate = { serverUpdate: { url: 'https://example.com/widget', intervalMinutes: 30, refresh: false } }
const dynamicOptions = { appIntent: { parameters: [{ name: 'team', title: 'Team', dynamicOptions: true }] } }
const placeholder = {
  appIntent: {
    parameters: [
      {
        name: 'team',
        title: 'Team',
        dynamicOptions: true,
        placeholder: { en: 'Choose a team', pl: 'Wybierz drużynę' },
      },
    ],
  },
}
const localizedOptions = {
  appIntent: {
    parameters: [
      {
        name: 'units',
        title: { en: 'Units', pl: 'Jednostki' },
        default: 'metric',
        options: [
          { value: 'metric', title: { en: 'Metric', pl: 'Metryczne' } },
          { value: 'imperial', title: 'Imperial' },
        ],
      },
    ],
  },
}

describe('widget bundle generators', () => {
  test.each([
    ['a server-rendered widget', [serverRendered('weather')]],
    ['a Dynamic Widget', [dynamic('plain')]],
    ['a Dynamic Widget with serverUpdate', [dynamic('plain', serverUpdate)]],
    [
      'a configurable widget with dynamicOptions and serverUpdate',
      [dynamic('cfg', { ...dynamicOptions, ...serverUpdate })],
    ],
    ['a dynamicOptions parameter with a placeholder', [dynamic('cfg', placeholder)]],
    [
      'server-rendered, plain Dynamic and configurable widgets together',
      [serverRendered('weather'), dynamic('plain'), dynamic('cfg', dynamicOptions)],
    ],
    [
      'a custom kind on server-rendered and Dynamic Widgets',
      [serverRendered('a', { kind: 'Legacy.Kind' }), dynamic('b', { kind: 'Legacy.Kind' })],
    ],
    [
      'localized names and a localized configurable widget',
      [serverRendered('weather', { displayName: { en: 'Weather', pl: 'Pogoda' } }), dynamic('cfg', localizedOptions)],
    ],
  ])('voltra apply and the Expo plugin generate the same bundle for %s', (_name, widgets) => {
    expect(code(cli.generateWidgetBundleSwift(widgets))).toEqual(code(plugin.generateWidgetBundleSwift(widgets)))
  })
})
