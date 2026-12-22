import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

import { getDynamicLiveActivityAttributesType } from '@use-voltra/expo-plugin'

import { validateIOSConfigPluginProps } from './validation'

function createProjectRoot(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'voltra-ios-validation-'))

  for (const [relativePath, contents] of Object.entries(files)) {
    const filePath = path.join(root, relativePath)
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fs.writeFileSync(filePath, contents)
  }

  return root
}

describe('validateIOSConfigPluginProps', () => {
  it('accepts valid groupIdentifier', () => {
    expect(() =>
      validateIOSConfigPluginProps({
        groupIdentifier: 'group.com.example.app',
      })
    ).not.toThrow()
  })

  it('rejects groupIdentifier without group. prefix', () => {
    expect(() =>
      validateIOSConfigPluginProps({
        groupIdentifier: 'com.example.app',
      })
    ).toThrow(/must start with 'group.'/)
  })

  it('accepts legacy widgets without an entry', () => {
    expect(() =>
      validateIOSConfigPluginProps({
        widgets: [
          {
            id: 'home',
            displayName: 'Home',
            description: 'Home widget',
          },
        ],
      })
    ).not.toThrow()
  })

  it('requires a valid widget entry when present and resolves it against the project root', () => {
    const projectRoot = createProjectRoot({
      'widgets/home.tsx': 'export default function HomeWidget() {}',
    })

    try {
      expect(() =>
        validateIOSConfigPluginProps(
          {
            widgets: [
              {
                id: 'home',
                entry: './widgets/home.tsx',
                displayName: 'Home',
                description: 'Home widget',
              },
            ],
          },
          projectRoot
        )
      ).not.toThrow()
    } finally {
      fs.rmSync(projectRoot, { recursive: true, force: true })
    }
  })

  it('rejects invalid widget entries when present', () => {
    const projectRoot = createProjectRoot({})

    try {
      expect(() =>
        validateIOSConfigPluginProps(
          {
            widgets: [
              {
                id: 'home',
                entry: './widgets/missing.tsx',
                displayName: 'Home',
                description: 'Home widget',
              },
            ],
          },
          projectRoot
        )
      ).toThrow(/Widget 'home': entry file not found at widgets\/missing\.tsx/)
    } finally {
      fs.rmSync(projectRoot, { recursive: true, force: true })
    }
  })

  it('accepts a custom widget kind', () => {
    expect(() =>
      validateIOSConfigPluginProps({
        widgets: [{ id: 'streak', kind: 'Widgets', displayName: 'Streak', description: 'Streak widget' }],
      })
    ).not.toThrow()
  })

  it('rejects an empty widget kind', () => {
    expect(() =>
      validateIOSConfigPluginProps({
        widgets: [{ id: 'streak', kind: ' ', displayName: 'Streak', description: 'Streak widget' }],
      })
    ).toThrow(/kind must be a non-empty string/)
  })

  it('rejects duplicate widget kinds, including a custom kind colliding with a default one', () => {
    expect(() =>
      validateIOSConfigPluginProps({
        widgets: [
          { id: 'a', kind: 'Widgets', displayName: 'A', description: 'A' },
          { id: 'b', kind: 'Widgets', displayName: 'B', description: 'B' },
        ],
      })
    ).toThrow(/Duplicate widget kind: 'Widgets'/)

    expect(() =>
      validateIOSConfigPluginProps({
        widgets: [
          { id: 'a', kind: 'Voltra_Widget_b', displayName: 'A', description: 'A' },
          { id: 'b', displayName: 'B', description: 'B' },
        ],
      })
    ).toThrow(/Duplicate widget kind: 'Voltra_Widget_b'/)
  })

  it('accepts Dynamic Live Activities independently from widget IDs', () => {
    const projectRoot = createProjectRoot({
      'widgets/order-finished.tsx': 'export default function OrderFinished() {}',
      'live-activities/order-finished.tsx': 'export default function OrderFinished() {}',
    })

    try {
      expect(() =>
        validateIOSConfigPluginProps(
          {
            groupIdentifier: 'group.com.example.app',
            widgets: [
              {
                id: 'order_finished',
                entry: './widgets/order-finished.tsx',
                displayName: 'Order finished',
                description: 'Order status',
              },
            ],
            liveActivities: [{ id: 'order_finished', entry: './live-activities/order-finished.tsx' }],
          },
          projectRoot
        )
      ).not.toThrow()
    } finally {
      fs.rmSync(projectRoot, { recursive: true, force: true })
    }
  })

  it('requires an App Group for Dynamic Live Activities', () => {
    expect(() =>
      validateIOSConfigPluginProps({
        liveActivities: [{ id: 'order_finished', entry: './live-activities/order-finished.tsx' }],
      })
    ).toThrow(/groupIdentifier is required when liveActivities is non-empty/)
  })

  it.each(['', 'order-finished', 'order finished', 'order.finished'])(
    'rejects invalid Dynamic Live Activity ID %p',
    (id) => {
      expect(() =>
        validateIOSConfigPluginProps({
          groupIdentifier: 'group.com.example.app',
          liveActivities: [{ id, entry: './live-activities/order-finished.tsx' }],
        })
      ).toThrow(/Dynamic Live Activity ID/)
    }
  )

  it.each([
    ['./live-activities/order-finished.txt', /Metro-importable source extension/],
    ['../live-activities/order-finished.tsx', /must stay within the project root/],
  ])('rejects invalid Dynamic Live Activity entry %p', (entry, error) => {
    expect(() =>
      validateIOSConfigPluginProps({
        groupIdentifier: 'group.com.example.app',
        liveActivities: [{ id: 'order_finished', entry }],
      })
    ).toThrow(error)
  })

  it('rejects duplicate Dynamic Live Activity IDs', () => {
    expect(() =>
      validateIOSConfigPluginProps({
        groupIdentifier: 'group.com.example.app',
        liveActivities: [
          { id: 'order_finished', entry: './live-activities/order-finished.tsx' },
          { id: 'order_finished', entry: './live-activities/order-finished-v2.tsx' },
        ],
      })
    ).toThrow(/Duplicate Dynamic Live Activity ID/)
  })

  it('rejects IDs that generate the same ActivityKit attributes type', () => {
    expect(() =>
      validateIOSConfigPluginProps({
        groupIdentifier: 'group.com.example.app',
        liveActivities: [
          { id: 'order_finished', entry: './live-activities/order-finished.tsx' },
          { id: 'order__finished', entry: './live-activities/order-finished-v2.tsx' },
        ],
      })
    ).toThrow(/generate the same ActivityKit attributes type/)
  })

  it('uses the public naming helper for generated attributes types', () => {
    expect(getDynamicLiveActivityAttributesType('order_finished')).toBe('VoltraOrderFinishedLiveActivityAttributes')
    expect(getDynamicLiveActivityAttributesType('order__finished')).toBe('VoltraOrderFinishedLiveActivityAttributes')
  })

  describe('shared intent and entity names', () => {
    const masjid = { name: 'masjid', title: 'Masjid', dynamicOptions: true, entityName: 'FollowedMasjid' }
    const widget = (id: string, appIntent: Record<string, unknown>) =>
      ({ id, displayName: id, description: id, appIntent } as never)
    const validate =
      (...widgets: never[]) =>
      () =>
        validateIOSConfigPluginProps({ widgets })

    it('accepts widgets that share an intent with the same parameters', () => {
      const appIntent = { intentName: 'SelectMasjidIntent', parameters: [masjid] }
      expect(validate(widget('a', appIntent), widget('b', appIntent))).not.toThrow()
    })

    it('rejects widgets that share an intent with different parameters', () => {
      const shared = (parameters: unknown[]) => ({ intentName: 'SelectMasjidIntent', parameters })
      const error = /share appIntent.intentName 'SelectMasjidIntent', so they must declare the same parameters/

      expect(validate(widget('a', shared([masjid])), widget('b', shared([{ name: 'city', title: 'City' }])))).toThrow(
        error
      )
      expect(
        validate(widget('a', shared([masjid])), widget('b', shared([{ ...masjid, entityName: 'OtherMasjid' }])))
      ).toThrow(error)
      const units = (values: string[]) => ({
        name: 'units',
        title: 'Units',
        options: values.map((value) => ({ value, title: value })),
      })
      expect(
        validate(widget('a', shared([units(['metric'])])), widget('b', shared([units(['metric', 'imperial'])])))
      ).toThrow(error)
    })

    it('rejects widgets that share an intent with a different title or default', () => {
      const shared = (parameters: unknown[]) => ({ intentName: 'SelectCityIntent', parameters })
      const city = { name: 'city', title: 'City', default: 'Warsaw' }
      const error = /share appIntent.intentName 'SelectCityIntent', so they must declare the same parameters/

      expect(validate(widget('a', shared([city])), widget('b', shared([{ ...city, title: 'Town' }])))).toThrow(error)
      expect(validate(widget('a', shared([city])), widget('b', shared([{ ...city, default: 'Krakow' }])))).toThrow(
        error
      )
    })

    it('accepts intent and entity names that are Swift type names, and leaves other clashes to the compiler', () => {
      expect(
        validate(widget('a', { intentName: 'SelectMasjidConfigurationAppIntent', parameters: [masjid] }))
      ).not.toThrow()
      expect(
        validate(widget('a', { intentName: 'View', parameters: [{ ...masjid, entityName: 'Color' }] }))
      ).not.toThrow()
    })

    it("rejects intent and entity names that aren't Swift identifiers or start with 'Voltra'", () => {
      const rule =
        "must start with a letter or underscore, contain only letters, digits and underscores, and not start with 'Voltra'"

      expect(validate(widget('a', { intentName: 'Select Masjid', parameters: [masjid] }))).toThrow(
        `appIntent.intentName ${rule}`
      )
      expect(validate(widget('a', { intentName: 'VoltraWidget_a_Intent', parameters: [masjid] }))).toThrow(
        `appIntent.intentName ${rule}`
      )
      expect(validate(widget('a', { parameters: [{ ...masjid, entityName: '1Masjid' }] }))).toThrow(
        `appIntent parameter 'masjid' entityName ${rule}`
      )
      expect(validate(widget('a', { parameters: [{ ...masjid, entityName: 'VoltraClientWidgetEntry' }] }))).toThrow(
        `appIntent parameter 'masjid' entityName ${rule}`
      )
    })

    it('rejects an entity name without dynamicOptions', () => {
      expect(
        validate(widget('a', { parameters: [{ name: 'masjid', title: 'Masjid', entityName: 'FollowedMasjid' }] }))
      ).toThrow("appIntent parameter 'masjid' entityName needs dynamicOptions")
    })

    it('rejects a dynamicOptions parameter without entityName in a shared intent', () => {
      const appIntent = {
        intentName: 'SelectMasjidIntent',
        parameters: [{ name: 'masjid', title: 'Masjid', dynamicOptions: true }],
      }
      expect(validate(widget('a', appIntent), widget('b', appIntent))).toThrow(
        "dynamicOptions parameter 'masjid' needs an entityName"
      )
    })

    it('rejects widgets that share an entity with a different placeholder', () => {
      const error = /share entityName 'FollowedMasjid', so they must declare the same placeholder/
      const placeholder = { ...masjid, placeholder: 'Choose a masjid' }

      expect(validate(widget('a', { parameters: [placeholder] }), widget('b', { parameters: [masjid] }))).toThrow(error)
      expect(
        validate(
          widget('a', { parameters: [placeholder] }),
          widget('b', { parameters: [{ ...placeholder, placeholder: 'Pick one' }] })
        )
      ).toThrow(error)
      expect(
        validate(widget('a', { parameters: [placeholder] }), widget('b', { parameters: [placeholder] }))
      ).not.toThrow()
    })

    it('accepts an entity shared by parameters with different names, since its choices are stored by entity name', () => {
      expect(
        validate(widget('a', { parameters: [masjid] }), widget('b', { parameters: [{ ...masjid, name: 'mosque' }] }))
      ).not.toThrow()
    })

    it('rejects an intent name that is also an entity name or an entity query', () => {
      const error = /and another intentName or entityName uses one of them/
      expect(validate(widget('a', { intentName: 'FollowedMasjid', parameters: [masjid] }))).toThrow(error)
      expect(validate(widget('a', { intentName: 'FollowedMasjidQuery', parameters: [masjid] }))).toThrow(error)
      expect(
        validate(widget('a', { parameters: [masjid, { ...masjid, name: 'query', entityName: 'FollowedMasjidQuery' }] }))
      ).toThrow(error)
    })
  })
})
