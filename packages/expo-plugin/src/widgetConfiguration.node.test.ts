import { collectWidgetConfigurationStrings, validateWidgetConfigurationCopy } from './widgetConfiguration'

const widget = {
  id: 'Weather',
  appIntent: {
    parameters: [
      {
        name: 'units',
        title: { en: 'Units', pl: 'Jednostki' },
        default: 'metric',
        options: [
          { value: 'metric', title: { en: 'Metric', pl: 'Metryczne' } },
          { value: 'us-customary', title: 'US customary' },
        ],
      },
      { name: 'city', default: 'Warsaw' },
    ],
  },
}

describe('collectWidgetConfigurationStrings', () => {
  it('lists parameter titles and option labels under stable keys', () => {
    expect(collectWidgetConfigurationStrings(widget).map(({ key }) => key)).toEqual([
      'voltra_widget_Weather_param_units_title',
      'voltra_widget_Weather_param_units_option_metric',
      'voltra_widget_Weather_param_units_option_us-customary',
    ])
  })

  it('lists a placeholder under its own key, after the title', () => {
    const dynamic = {
      id: 'w',
      appIntent: {
        parameters: [
          { name: 'city', title: 'City', dynamicOptions: true, placeholder: { en: 'Choose', de: 'Wählen' } },
        ],
      },
    }
    expect(collectWidgetConfigurationStrings(dynamic)).toEqual([
      { key: 'voltra_widget_w_param_city_title', label: 'City' },
      { key: 'voltra_widget_w_param_city_placeholder', label: { en: 'Choose', de: 'Wählen' } },
    ])
  })

  it('sanitises every key segment with the given function', () => {
    const android = (value: string) => value.toLowerCase().replace(/[^a-z0-9_]/g, '_')
    expect(collectWidgetConfigurationStrings(widget, android).map(({ key }) => key)).toContain(
      'voltra_widget_weather_param_units_option_us_customary'
    )
  })
})

describe('validateWidgetConfigurationCopy', () => {
  it('accepts locale-map titles and static options', () => {
    expect(() => validateWidgetConfigurationCopy(widget, { requireParameterTitle: false })).not.toThrow()
  })

  it('requires a title on iOS', () => {
    expect(() => validateWidgetConfigurationCopy(widget, { requireParameterTitle: true })).toThrow(
      "appIntent parameter 'city' needs a title"
    )
  })

  it('rejects a default that is not one of the options', () => {
    const invalid = {
      id: 'w',
      appIntent: {
        parameters: [{ name: 'units', title: 'Units', default: 'kelvin', options: [{ value: 'metric', title: 'M' }] }],
      },
    }
    expect(() => validateWidgetConfigurationCopy(invalid, { requireParameterTitle: true })).toThrow(
      "default 'kelvin' is not one of its options"
    )
  })

  it('accepts dynamicOptions, whose choices the app sets at runtime', () => {
    const dynamic = { id: 'w', appIntent: { parameters: [{ name: 'masjid', title: 'Masjid', dynamicOptions: true }] } }
    expect(() => validateWidgetConfigurationCopy(dynamic, { requireParameterTitle: true })).not.toThrow()
  })

  it('validates a placeholder like a title, and only with dynamicOptions', () => {
    const withParameter = (parameter: Record<string, unknown>) =>
      ({ id: 'w', appIntent: { parameters: [{ name: 'city', title: 'City', ...parameter }] } } as never)
    const validate = (parameter: Record<string, unknown>) => () =>
      validateWidgetConfigurationCopy(withParameter(parameter), { requireParameterTitle: true })

    expect(validate({ dynamicOptions: true, placeholder: 'Choose a city' })).not.toThrow()
    expect(validate({ dynamicOptions: true, placeholder: { en: 'Choose', de: 'Wählen' } })).not.toThrow()
    expect(validate({ dynamicOptions: true, placeholder: ' ' })).toThrow(
      "appIntent parameter 'city' placeholder is required"
    )
    expect(validate({ dynamicOptions: true, placeholder: 3 })).toThrow(
      "appIntent parameter 'city' placeholder must be a string or a locale map"
    )
    expect(validate({ placeholder: 'Choose a city' })).toThrow(
      "appIntent parameter 'city' placeholder needs dynamicOptions"
    )
  })

  it('rejects dynamicOptions alongside options or a default, and a non-boolean dynamicOptions', () => {
    const withParameter = (parameter: Record<string, unknown>) => ({
      id: 'w',
      appIntent: { parameters: [{ name: 'masjid', title: 'Masjid', ...parameter }] },
    })
    const conflict = "appIntent parameter 'masjid' has dynamicOptions, so it cannot also declare options or a default"

    expect(() =>
      validateWidgetConfigurationCopy(
        withParameter({ dynamicOptions: true, options: [{ value: 'a', title: 'A' }] }) as never,
        { requireParameterTitle: true }
      )
    ).toThrow(conflict)
    expect(() =>
      validateWidgetConfigurationCopy(withParameter({ dynamicOptions: true, default: 'a' }) as never, {
        requireParameterTitle: true,
      })
    ).toThrow(conflict)
    expect(() =>
      validateWidgetConfigurationCopy(withParameter({ dynamicOptions: 'yes' }) as never, {
        requireParameterTitle: true,
      })
    ).toThrow("appIntent parameter 'masjid' dynamicOptions must be a boolean")
  })

  it('rejects duplicate option values, invalid names and bad locale maps', () => {
    const base = { id: 'w' }
    expect(() =>
      validateWidgetConfigurationCopy(
        {
          ...base,
          appIntent: {
            parameters: [
              {
                name: 'units',
                title: 'Units',
                options: [
                  { value: 'a', title: 'A' },
                  { value: 'a', title: 'B' },
                ],
              },
            ],
          },
        },
        { requireParameterTitle: true }
      )
    ).toThrow("lists option 'a' twice")
    expect(() =>
      validateWidgetConfigurationCopy(
        { ...base, appIntent: { parameters: [{ name: 'my-param', title: 'x' }] } },
        { requireParameterTitle: true }
      )
    ).toThrow('.name must start with a letter')
    expect(() =>
      validateWidgetConfigurationCopy(
        { ...base, appIntent: { parameters: [{ name: 'units', title: {} }] } },
        { requireParameterTitle: true }
      )
    ).toThrow("appIntent parameter 'units' title locale map must not be empty")
  })
})
