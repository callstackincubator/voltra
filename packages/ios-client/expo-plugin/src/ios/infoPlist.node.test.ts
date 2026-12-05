import type { IOSWidgetConfig } from '../types'
import { dynamicWidgetParameterEntities, dynamicWidgetParameterNames } from './infoPlist'

describe('dynamicWidgetParameterNames', () => {
  it('lists every Dynamic Widget with its dynamicOptions parameters, and leaves out payload widgets', () => {
    const widgets = [
      {
        id: 'prayer',
        entry: './widgets/prayer.tsx',
        appIntent: {
          parameters: [
            { name: 'masjid', title: 'Masjid', dynamicOptions: true },
            { name: 'units', title: 'Units', default: 'metric' },
          ],
        },
      },
      { id: 'clock', entry: './widgets/clock.tsx' },
      { id: 'payload' },
    ] as IOSWidgetConfig[]

    expect(dynamicWidgetParameterNames(widgets)).toEqual({ prayer: ['masjid'], clock: [] })
  })

  it('is undefined without Dynamic Widgets, so the key is removed', () => {
    expect(dynamicWidgetParameterNames([{ id: 'payload' }] as IOSWidgetConfig[])).toBeUndefined()
    expect(dynamicWidgetParameterNames(undefined)).toBeUndefined()
  })
})

describe('dynamicWidgetParameterEntities', () => {
  it('maps each named dynamicOptions parameter to its entity, so widgets that share one share its choices', () => {
    const masjid = { name: 'masjid', title: 'Masjid', dynamicOptions: true, entityName: 'FollowedMasjid' }
    const widgets = [
      { id: 'prayer_times', entry: './widgets/prayer.tsx', appIntent: { parameters: [masjid] } },
      { id: 'prayer_times_lock_screen', entry: './widgets/prayer.tsx', appIntent: { parameters: [masjid] } },
      {
        id: 'unnamed',
        entry: './widgets/team.tsx',
        appIntent: { parameters: [{ name: 'team', title: 'Team', dynamicOptions: true }] },
      },
    ] as IOSWidgetConfig[]

    expect(dynamicWidgetParameterEntities(widgets)).toEqual({
      prayer_times: { masjid: 'FollowedMasjid' },
      prayer_times_lock_screen: { masjid: 'FollowedMasjid' },
    })
  })

  it('is undefined when no parameter names its entity, so the key is removed', () => {
    expect(
      dynamicWidgetParameterEntities([{ id: 'clock', entry: './widgets/clock.tsx' }] as IOSWidgetConfig[])
    ).toBeUndefined()
  })
})
