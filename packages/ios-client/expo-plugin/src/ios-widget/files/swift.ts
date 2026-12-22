import dedent from 'dedent'
import * as fs from 'fs'
import * as path from 'path'

import {
  isWidgetLocalizedMap,
  logger,
  prerenderWidgetState,
  widgetLabelEnglish,
  widgetParameterOptionKey,
  widgetParameterPlaceholderKey,
  widgetParameterTitleKey,
  type PrerenderedWidgetStates,
  type WidgetLabel,
} from '@use-voltra/expo-plugin'

import { DEFAULT_WIDGET_FAMILIES, WIDGET_FAMILY_MAP, widgetKind } from '../../constants'
import type { AppIntentParameter, IOSDynamicLiveActivityConfig, IOSWidgetConfig } from '../../types'
import { VOLTRA_WIDGET_STRINGS_BASENAME } from '../../utils/fileDiscovery'
import { detectClientRenderedWidgets, type DetectedIOSWidget } from '../clientRendered'
import { prerenderClientRenderedWidgets } from '../clientRenderedPrerender'
import {
  generateDynamicLiveActivitiesSwift,
  generateDynamicLiveActivityTypesSwift,
  generateDynamicLiveActivityWidgetInstances,
} from '../dynamic-live-activity/swift'

import { escapeForSwiftStringLiteral } from './swift-utils'

export interface GenerateSwiftFilesOptions {
  targetPath: string
  projectRoot: string
  widgets?: IOSWidgetConfig[]
  liveActivities?: IOSDynamicLiveActivityConfig[]
}

type RenderWidgetToString = (variants: unknown) => string

// ============================================================================
// Main Function
// ============================================================================

/**
 * Generates all Swift files for the widget extension.
 *
 * This creates:
 * - VoltraWidgetInitialStates.swift (pre-rendered widget states)
 * - VoltraWidgetBundle.swift (widget bundle definition)
 */
export async function generateSwiftFiles(options: GenerateSwiftFilesOptions): Promise<void> {
  const { targetPath, projectRoot, widgets, liveActivities } = options

  // Dynamic import keeps the plugin CommonJS-compatible while resolving the current package entry.
  const serverModuleId = '@use-voltra/ios/server'
  const { renderWidgetToString } = (await import(serverModuleId)) as {
    renderWidgetToString: RenderWidgetToString
  }

  // Tag each widget with its rendering mode (server vs Dynamic Widget) by inspecting the
  // app.json entry module. See ../clientRendered.ts.
  const detectedWidgets = detectClientRenderedWidgets(widgets || [], projectRoot)
  const clientWidgetCount = detectedWidgets.filter((w) => w.clientRendered).length
  if (clientWidgetCount > 0) {
    logger.info(`Detected ${clientWidgetCount} Dynamic Widget(s) — generating Provider scaffolding`)
  }

  // Prerender widget initial states. Widgets with `initialStatePath` go through the existing
  // multi-family WidgetVariants → JSON path; Dynamic Widgets go through the entry-module path
  // (call the default export with default props + minimal env, run renderVoltraVariantToJson,
  // stringify). Both produce entries in the same map shape so
  // VoltraWidgetInitialStates.swift can read either via the same lookup at runtime.
  const serverWidgets = detectedWidgets.filter((w) => !w.clientRendered)
  const serverStates = await prerenderWidgetState(serverWidgets, projectRoot, renderWidgetToString, 'ios')
  const clientStates = await prerenderClientRenderedWidgets(detectedWidgets, projectRoot)
  const prerenderedStates = new Map([...serverStates, ...clientStates])

  syncVoltraWidgetGalleryStrings(targetPath, widgets)

  // Generate the initial states Swift file
  const initialStatesContent = generateInitialStatesSwift(prerenderedStates)
  const initialStatesPath = path.join(targetPath, 'VoltraWidgetInitialStates.swift')
  fs.writeFileSync(initialStatesPath, initialStatesContent)

  logger.info(
    `Generated VoltraWidgetInitialStates.swift with ${prerenderedStates.size} widget(s) (localized initial states where configured)`
  )

  // Generate the widget bundle Swift file
  const widgetBundleContent =
    detectedWidgets.length > 0 || (liveActivities?.length ?? 0) > 0
      ? generateWidgetBundleSwift(detectedWidgets, liveActivities ?? [])
      : generateDefaultWidgetBundleSwift()

  const widgetBundlePath = path.join(targetPath, 'VoltraWidgetBundle.swift')
  fs.writeFileSync(widgetBundlePath, widgetBundleContent)

  logger.info(`Generated VoltraWidgetBundle.swift with ${widgets?.length ?? 0} home screen widgets`)

  fs.writeFileSync(
    path.join(targetPath, 'VoltraDynamicLiveActivityTypes.swift'),
    generateDynamicLiveActivityTypesSwift(liveActivities ?? [])
  )
  fs.writeFileSync(
    path.join(targetPath, 'VoltraDynamicLiveActivities.swift'),
    generateDynamicLiveActivitiesSwift(liveActivities ?? [])
  )
  logger.info(`Generated Dynamic Live Activity Swift scaffolding with ${liveActivities?.length ?? 0} definition(s)`)
}

const GENERATED_INITIAL_STATE_LOCALE_HELPER = dedent`
  private enum VoltraGeneratedInitialStateLocale {
    static func pickJson(from perLocale: [String: String], preferredLanguages: [String]) -> String? {
      let entries = perLocale.filter { !$0.value.isEmpty }
      if entries.isEmpty {
        return nil
      }

      func normalize(_ tag: String) -> String {
        tag.trimmingCharacters(in: .whitespacesAndNewlines)
          .lowercased()
          .replacingOccurrences(of: "_", with: "-")
      }

      var byNorm: [String: String] = [:]
      for (k, v) in entries {
        byNorm[normalize(k)] = v
      }

      for pref in preferredLanguages {
        let n = normalize(pref)
        if let direct = byNorm[n] {
          return direct
        }
        let lang = n.split(separator: "-").first.map(String.init) ?? n
        for (key, val) in entries {
          let kn = normalize(key)
          let keyLang = kn.split(separator: "-").first.map(String.init) ?? kn
          if keyLang == lang {
            return val
          }
        }
      }

      if let en = byNorm["en"] {
        return en
      }
      if let englishFamily = entries.keys.sorted().first(where: {
        let normalized = normalize($0)
        return normalized == "en" || normalized.hasPrefix("en-")
      }) {
        return entries[englishFamily]
      }
      if let def = byNorm["__default"] {
        return def
      }

      let sorted = entries.keys.sorted()
      guard let firstKey = sorted.first else {
        return nil
      }
      return entries[firstKey]
    }

    static func preferredLanguageTags() -> [String] {
      Locale.preferredLanguages
    }
  }
`

// ============================================================================
// Widget gallery localization: *.lproj/VoltraWidgets.strings + LocalizedStringResource
//
// We use classic .strings tables (not .xcstrings): the `xcode` npm library assigns
// unknown lastKnownFileType to .xcstrings, so Xcode may not treat them as string tables
// and lookups fall back to English defaultValue.
//
// LocalizedStringResource is still appropriate for extensions (deferred resolution).
// https://developer.apple.com/documentation/foundation/localizedstringresource
// ============================================================================

function escapeDotStringsValue(s: string): string {
  return escapeForSwiftStringLiteral(s)
}

function collectGalleryStringsByLocale(widgets: IOSWidgetConfig[]): Map<string, Record<string, string>> {
  const byLocale = new Map<string, Record<string, string>>()

  const add = (locale: string, key: string, value: string) => {
    let bucket = byLocale.get(locale)
    if (!bucket) {
      bucket = {}
      byLocale.set(locale, bucket)
    }
    bucket[key] = value
  }

  for (const w of widgets) {
    if (isWidgetLocalizedMap(w.displayName)) {
      const key = `voltra_widget_${w.id}_displayName`
      for (const [locale, val] of Object.entries(w.displayName)) {
        if (typeof val === 'string' && val.trim()) {
          add(locale, key, val)
        }
      }
    }
    if (isWidgetLocalizedMap(w.description)) {
      const key = `voltra_widget_${w.id}_description`
      for (const [locale, val] of Object.entries(w.description)) {
        if (typeof val === 'string' && val.trim()) {
          add(locale, key, val)
        }
      }
    }
  }

  return byLocale
}

function formatVoltraWidgetsStringsFile(entries: Record<string, string>): string {
  const sortedKeys = Object.keys(entries).sort()
  const lines = sortedKeys.map((k) => `"${k}" = "${escapeDotStringsValue(entries[k]!)}";`)
  return `/* Voltra widget gallery strings (auto-generated) */\n${lines.join('\n')}\n`
}

/** Remove generated gallery strings and obsolete string catalog before rewriting. */
function clearVoltraWidgetGalleryStringArtifacts(targetPath: string): void {
  const catalogPath = path.join(targetPath, 'VoltraWidgets.xcstrings')
  if (fs.existsSync(catalogPath)) {
    fs.unlinkSync(catalogPath)
  }

  if (!fs.existsSync(targetPath)) {
    return
  }

  for (const entry of fs.readdirSync(targetPath)) {
    if (!entry.endsWith('.lproj')) {
      continue
    }
    const stringsPath = path.join(targetPath, entry, VOLTRA_WIDGET_STRINGS_BASENAME)
    if (fs.existsSync(stringsPath)) {
      fs.unlinkSync(stringsPath)
    }
    const dirPath = path.join(targetPath, entry)
    try {
      if (fs.existsSync(dirPath) && fs.readdirSync(dirPath).length === 0) {
        fs.rmdirSync(dirPath)
      }
    } catch {
      /* ignore */
    }
  }
}

/**
 * Writes `<locale>.lproj/VoltraWidgets.strings` for locale-map gallery labels.
 */
function syncVoltraWidgetGalleryStrings(targetPath: string, widgets: IOSWidgetConfig[] | undefined): void {
  const list = widgets ?? []
  clearVoltraWidgetGalleryStringArtifacts(targetPath)

  if (list.length === 0) {
    return
  }

  const byLocale = collectGalleryStringsByLocale(list)
  if (byLocale.size === 0) {
    return
  }

  for (const [locale, kv] of byLocale) {
    const lproj = path.join(targetPath, `${locale}.lproj`)
    fs.mkdirSync(lproj, { recursive: true })
    fs.writeFileSync(path.join(lproj, VOLTRA_WIDGET_STRINGS_BASENAME), formatVoltraWidgetsStringsFile(kv), 'utf8')
  }
}

function widgetUsesGalleryLocalization(widget: IOSWidgetConfig): boolean {
  return isWidgetLocalizedMap(widget.displayName) || isWidgetLocalizedMap(widget.description)
}

/**
 * Widget gallery title / description: deferred lookup via LocalizedStringResource when using a locale map
 * (recommended for extensions); plain Text for single-string config.
 */
function iosWidgetGalleryLabelSwiftExpr(
  widgetId: string,
  field: 'displayName' | 'description',
  label: WidgetLabel
): string {
  if (!isWidgetLocalizedMap(label)) {
    return `Text("${escapeForSwiftStringLiteral(label)}")`
  }

  const key = `voltra_widget_${widgetId}_${field}`
  const defaultEnglish = escapeForSwiftStringLiteral(widgetLabelEnglish(label))

  return `Text(LocalizedStringResource("${key}", defaultValue: String.LocalizationValue("${defaultEnglish}"), table: "VoltraWidgets"))`
}

/**
 * Generates Swift code for a single widget struct. Dispatches on rendering mode:
 *  - server-rendered → `VoltraHomeWidgetProvider` + `VoltraHomeWidgetView` (existing path)
 *  - Dynamic Widget → `VoltraClientWidgetProvider` + `VoltraClientWidgetContentView`
 *    (the content view internally renders via VoltraHomeWidgetView so the UI layer is
 *    identical to the fallback state path — see VoltraClientWidgetRuntime.swift)
 *  - Dynamic Widget with a `serverUpdate` → `VoltraDynamicWidgetServerUpdateProvider`, which wraps
 *    the one above and adds the fetch, the commit and the schedule
 *
 * `entry` picks the render engine and `serverUpdate` picks where the data comes from, so the two
 * keys together select one of four providers. Runtime code never asks "is this server-driven?" —
 * the answer is baked in here, once, at generate time.
 */
function widgetUsesAppIntent(widget: DetectedIOSWidget): boolean {
  return widget.clientRendered && !!widget.appIntent && widget.appIntent.parameters.length > 0
}

function generateWidgetStruct(widget: DetectedIOSWidget, emittedTypes: Set<string>): string {
  // Client-rendered widgets with an appIntent config get a native "Edit Widget" sheet via
  // AppIntentConfiguration; the configured params flow into env.configuration.
  if (widgetUsesAppIntent(widget)) {
    return generateClientAppIntentWidgetCode(widget, emittedTypes)
  }

  const families = widget.supportedFamilies ?? DEFAULT_WIDGET_FAMILIES
  const familiesSwift = families.map((f) => WIDGET_FAMILY_MAP[f]).join(', ')

  // Sanitize the widget id for use as a Swift identifier
  const structName = `VoltraWidget_${widget.id}`

  const displayNameExpr = iosWidgetGalleryLabelSwiftExpr(widget.id, 'displayName', widget.displayName)
  const descriptionExpr = iosWidgetGalleryLabelSwiftExpr(widget.id, 'description', widget.description)

  const clientProviderName = widget.serverUpdate
    ? 'VoltraDynamicWidgetServerUpdateProvider'
    : 'VoltraClientWidgetProvider'

  const providerAndContent = widget.clientRendered
    ? dedent`
        provider: ${clientProviderName}(
          widgetId: widgetId,
          initialState: VoltraWidgetInitialStates.getInitialState(for: widgetId)
        )
      ) { entry in
        VoltraClientWidgetContentView(
          entry: entry,
          initialState: VoltraWidgetInitialStates.getInitialState(for: widgetId),
          retryButton: voltraDynamicWidgetRetryButton
        )
      }`
    : dedent`
        provider: VoltraHomeWidgetProvider(
          widgetId: widgetId,
          initialState: VoltraWidgetInitialStates.getInitialState(for: widgetId)
        )
      ) { entry in
        VoltraHomeWidgetView(entry: entry)
      }`

  return dedent`
    public struct ${structName}: Widget {
      private let widgetId = "${widget.id}"

      public init() {}

      public var body: some WidgetConfiguration {
        StaticConfiguration(
          kind: "${widgetKind(widget)}",
          ${providerAndContent}
        .configurationDisplayName(${displayNameExpr})
        .description(${descriptionExpr})
        .supportedFamilies([${familiesSwift}])
        .contentMarginsDisabled()
      }
    }
  `
}

/**
 * Generates a Dynamic Widget backed by AppIntentConfiguration (iOS 17+): a
 * WidgetConfigurationIntent (params + code defaults), an AppIntentTimelineProvider that loads the
 * bundle via the shared client runtime, and an AppIntentConfiguration widget. The configured
 * params are passed into the render as env.configuration; the native "Edit Widget" sheet edits them.
 */
/**
 * A string literal for a title on the Edit Widget sheet (ADR 0009 §6). A plain string is compiled in
 * as-is. A locale map becomes a bare string-literal key into the extension's default `Localizable`
 * table, which `syncExtensionLocalizableStrings` fills for every declared language: the one form
 * the App Intents metadata processor is documented to accept without question.
 */
function sheetStringLiteral(label: WidgetLabel, key: string): string {
  return `"${escapeForSwiftStringLiteral(isWidgetLocalizedMap(label) ? key : label)}"`
}

function dynamicOptionEntityName(widgetId: string, parameter: AppIntentParameter): string {
  return parameter.entityName ?? `VoltraWidget_${widgetId}_${parameter.name}_Choice`
}

/**
 * Widgets share an intent or entity by giving it the same name, so the first widget that uses a name
 * generates its type and the rest refer to it.
 */
function claimSwiftType(emittedTypes: Set<string>, name: string): boolean {
  if (emittedTypes.has(name)) {
    return false
  }
  emittedTypes.add(name)
  return true
}

/**
 * A `dynamicOptions` parameter lists choices the app sets at runtime with
 * `setWidgetParameterOptions`, so it becomes an `AppEntity` whose query reads them from the App
 * Group. The first choice is the default, and a placement whose choice went away falls back to it.
 * A named entity reads one set of choices, shared by every widget that declares it.
 *
 * With a `placeholder`, the default is an entity with the id `""` instead, so the sheet shows the
 * placeholder while nothing is picked; the widget resolves `""` to the first choice.
 */
function generateDynamicOptionEntity(widgetId: string, parameter: AppIntentParameter): string {
  const entityName = dynamicOptionEntityName(widgetId, parameter)
  const typeTitle = sheetStringLiteral(parameter.title, widgetParameterTitleKey(widgetId, parameter.name))
  const placeholder =
    parameter.placeholder === undefined
      ? undefined
      : sheetStringLiteral(parameter.placeholder, widgetParameterPlaceholderKey(widgetId, parameter.name))

  return [
    '@available(iOS 17.0, *)',
    `struct ${entityName}: AppEntity {`,
    '  let id: String',
    '  let title: String',
    '',
    `  static var typeDisplayRepresentation: TypeDisplayRepresentation = ${typeTitle}`,
    `  static var defaultQuery = ${entityName}Query()`,
    '',
    '  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\\(title)") }',
    '}',
    '',
    '@available(iOS 17.0, *)',
    `struct ${entityName}Query: EntityQuery {`,
    `  func entities(for identifiers: [String]) async throws -> [${entityName}] {`,
    placeholder
      ? '    ([placeholder()] + choices()).filter { identifiers.contains($0.id) }'
      : '    choices().filter { identifiers.contains($0.id) }',
    '  }',
    '',
    `  func suggestedEntities() async throws -> [${entityName}] { choices() }`,
    '',
    `  func defaultResult() async -> ${entityName}? { ${placeholder ? 'placeholder()' : 'choices().first'} }`,
    '',
    '  /// The value a placement gets when its choice is gone, or "" when there are no choices.',
    '  func fallbackValue() -> String { choices().first?.id ?? "" }',
    '',
    ...(placeholder
      ? [
          `  private func placeholder() -> ${entityName} {`,
          `    ${entityName}(id: "", title: String(localized: ${placeholder}))`,
          '  }',
          '',
        ]
      : []),
    `  private func choices() -> [${entityName}] {`,
    parameter.entityName
      ? `    VoltraWidgetDefaults.entityParameterOptions(entityName: "${entityName}")`
      : `    VoltraWidgetDefaults.widgetParameterOptions(widgetId: "${escapeForSwiftStringLiteral(
          widgetId
        )}", parameter: "${escapeForSwiftStringLiteral(parameter.name)}")`,
    `      .map { ${entityName}(id: $0.value, title: $0.title) }`,
    '  }',
    '}',
  ].join('\n')
}

function parameterOptionEnumName(widgetId: string, parameterName: string): string {
  return `VoltraWidget_${widgetId}_${parameterName}_Option`
}

/**
 * Static `options` become an `AppEnum`, so the sheet shows a picker of localised labels instead of
 * a free-text field. Cases are positional (`option0`…) because option values are free-form; the raw
 * value is the option's `value`, which is what `env.configuration` receives.
 */
function generateParameterOptionEnum(widgetId: string, parameter: AppIntentParameter): string {
  const options = parameter.options ?? []
  const enumName = parameterOptionEnumName(widgetId, parameter.name)
  const cases = options
    .map((option, index) => `  case option${index} = "${escapeForSwiftStringLiteral(option.value)}"`)
    .join('\n')
  const representations = options
    .map(
      (option, index) =>
        `    .option${index}: ${sheetStringLiteral(
          option.title,
          widgetParameterOptionKey(widgetId, parameter.name, option.value)
        )},`
    )
    .join('\n')
  const typeTitle = sheetStringLiteral(parameter.title, widgetParameterTitleKey(widgetId, parameter.name))

  return [
    '@available(iOS 17.0, *)',
    `enum ${enumName}: String, AppEnum {`,
    cases,
    '',
    `  static var typeDisplayRepresentation: TypeDisplayRepresentation = ${typeTitle}`,
    `  static var caseDisplayRepresentations: [${enumName}: DisplayRepresentation] = [`,
    representations,
    '  ]',
    '}',
  ].join('\n')
}

/** Index of the option `parameter.default` names, or the first option. */
function defaultOptionIndex(parameter: AppIntentParameter): number {
  const index = (parameter.options ?? []).findIndex((option) => option.value === parameter.default)
  return index >= 0 ? index : 0
}

/**
 * Generates a Dynamic Widget backed by AppIntentConfiguration (iOS 17+): a
 * WidgetConfigurationIntent (params + code defaults), an AppIntentTimelineProvider that loads the
 * bundle via the shared client runtime, and an AppIntentConfiguration widget. The configured
 * params are passed into the render as env.configuration; the native "Edit Widget" sheet edits them.
 */
function generateClientAppIntentWidgetCode(widget: DetectedIOSWidget, emittedTypes: Set<string>): string {
  const params = widget.appIntent!.parameters
  const families = widget.supportedFamilies ?? DEFAULT_WIDGET_FAMILIES
  const familiesSwift = families.map((f) => WIDGET_FAMILY_MAP[f]).join(', ')
  const intentName = widget.appIntent!.intentName ?? `VoltraWidget_${widget.id}_Intent`
  const providerName = `VoltraWidget_${widget.id}_ClientProvider`
  const intentTitle = escapeForSwiftStringLiteral(`Configure ${widgetLabelEnglish(widget.displayName)}`)
  const displayNameExpr = iosWidgetGalleryLabelSwiftExpr(widget.id, 'displayName', widget.displayName)
  const descriptionExpr = iosWidgetGalleryLabelSwiftExpr(widget.id, 'description', widget.description)

  const hasOptions = (p: AppIntentParameter) => (p.options?.length ?? 0) > 0
  const hasDynamicOptions = (p: AppIntentParameter) => p.dynamicOptions === true
  // The raw default, as env.configuration sees it before the user configures anything. A
  // dynamicOptions placeholder only renders before the app has set any choices.
  const swiftDefault = (p: AppIntentParameter) =>
    hasDynamicOptions(p)
      ? '""'
      : hasOptions(p)
      ? `"${escapeForSwiftStringLiteral(p.options![defaultOptionIndex(p)]!.value)}"`
      : `"${escapeForSwiftStringLiteral(p.default ?? '')}"`
  const swiftType = (p: AppIntentParameter) =>
    hasDynamicOptions(p)
      ? `${dynamicOptionEntityName(widget.id, p)}?`
      : hasOptions(p)
      ? parameterOptionEnumName(widget.id, p.name)
      : 'String'
  const parameterDefault = (p: AppIntentParameter) =>
    hasOptions(p) ? `.option${defaultOptionIndex(p)}` : swiftDefault(p)
  // An entity parameter has no code default: it is nil until the user picks, and when the picked
  // choice is no longer offered, so both fall back to the first choice. So does a placeholder's "".
  const configuredValue = (p: AppIntentParameter) =>
    hasDynamicOptions(p)
      ? `(${
          p.placeholder === undefined
            ? `configuration.${p.name}?.id`
            : `(configuration.${p.name}?.id).flatMap { $0.isEmpty ? nil : $0 }`
        } ?? ${dynamicOptionEntityName(widget.id, p)}Query().fallbackValue())`
      : hasOptions(p)
      ? `configuration.${p.name}.rawValue`
      : `configuration.${p.name}`
  const dictLiteral = (entries: string[]) => (entries.length > 0 ? `[${entries.join(', ')}]` : '[:]')

  const optionEnums = [
    ...params.filter(hasOptions).map((p) => generateParameterOptionEnum(widget.id, p)),
    ...params
      .filter((p) => hasDynamicOptions(p) && claimSwiftType(emittedTypes, dynamicOptionEntityName(widget.id, p)))
      .map((p) => generateDynamicOptionEntity(widget.id, p)),
  ].join('\n\n')
  const paramDecls = params
    .map((p) => {
      const title = sheetStringLiteral(p.title, widgetParameterTitleKey(widget.id, p.name))
      const defaultArgument = hasDynamicOptions(p) ? '' : `, default: ${parameterDefault(p)}`
      return `  @Parameter(title: ${title}${defaultArgument})\n  var ${p.name}: ${swiftType(p)}`
    })
    .join('\n\n')
  const initParams = params.map((p) => `${p.name}: ${swiftType(p)}`).join(', ')
  const initBody = params.map((p) => `    self.${p.name} = ${p.name}`).join('\n')
  const configuredDict = dictLiteral(params.map((p) => `"${p.name}": ${configuredValue(p)}`))
  const defaultDict = dictLiteral(params.map((p) => `"${p.name}": ${swiftDefault(p)}`))
  const intentDecl = claimSwiftType(emittedTypes, intentName)
    ? dedent`
      @available(iOS 17.0, *)
      struct ${intentName}: WidgetConfigurationIntent {
        static var title: LocalizedStringResource = "${intentTitle}"

      ${paramDecls}

        init() {}
        init(${initParams}) {
      ${initBody}
        }
      }
    ` + '\n\n'
    : ''
  // A server-driven Dynamic Widget fetches on every timeline request and schedules the next one
  // from its resolved interval; a plain one has nothing to ask again for, so its policy is .never.
  const appIntentTimelineBody = widget.serverUpdate
    ? dedent`
        return await VoltraDynamicWidgetServerUpdateProvider.timeline(
          widgetId: widgetId,
          family: context.family,
          configuration: ${configuredDict}
        )`
    : dedent`
        let entry = await VoltraClientWidgetProvider.loadEntry(widgetId: widgetId, configuration: ${configuredDict})
        return Timeline(entries: VoltraClientWidgetProvider.timelineEntries(from: entry), policy: .never)`

  return dedent`
    // MARK: - Client-rendered AppIntent widget: ${widget.id}
    ${optionEnums ? `\n${optionEnums}\n` : ''}
${intentDecl}    @available(iOS 17.0, *)
    private struct ${providerName}: AppIntentTimelineProvider {
      typealias Intent = ${intentName}
      typealias Entry = VoltraClientWidgetEntry

      private let widgetId = "${widget.id}"

      func placeholder(in _: Context) -> VoltraClientWidgetEntry {
        VoltraClientWidgetEntry(date: Date(), widgetId: widgetId, bundleReady: false, configuration: ${defaultDict})
      }

      func snapshot(for configuration: ${intentName}, in _: Context) async -> VoltraClientWidgetEntry {
        await VoltraClientWidgetProvider.loadEntry(widgetId: widgetId, configuration: ${configuredDict})
      }

      func timeline(for configuration: ${intentName}, in context: Context) async -> Timeline<VoltraClientWidgetEntry> {
    ${appIntentTimelineBody}
      }
    }

    @available(iOS 17.0, *)
    public struct VoltraWidget_${widget.id}: Widget {
      private let widgetId = "${widget.id}"

      public init() {}

      public var body: some WidgetConfiguration {
        AppIntentConfiguration(
          kind: "${widgetKind(widget)}",
          intent: ${intentName}.self,
          provider: ${providerName}()
        ) { entry in
          VoltraClientWidgetContentView(
            entry: entry,
            initialState: VoltraWidgetInitialStates.getInitialState(for: widgetId),
            retryButton: voltraDynamicWidgetRetryButton
          )
        }
        .configurationDisplayName(${displayNameExpr})
        .description(${descriptionExpr})
        .supportedFamilies([${familiesSwift}])
        .contentMarginsDisabled()
      }
    }
  `
}

/**
 * The retry button of the Dynamic Widget dev error view (ADR 0013 §4). It is generated into the
 * extension rather than shipped in VoltraWidgetRuntime because the extension's App Intents metadata
 * only lists intents defined in the extension target; a button built from a library's intent draws
 * but does nothing when tapped.
 *
 * A timeline reload is the whole retry: the dev provider fetches the bundle from Metro and evaluates
 * it on every `getTimeline`. Below iOS 17 there is no button, and the view says to reload instead.
 */
const DYNAMIC_WIDGET_RETRY_SWIFT = dedent`
  // MARK: - Dynamic Widget retry (dev error view)

  @available(iOS 17.0, *)
  struct VoltraDynamicWidgetRetryIntent: AppIntent {
    static var title: LocalizedStringResource = "Retry Dynamic Widget"
    static var isDiscoverable: Bool = false

    @Parameter(title: "Widget ID")
    var widgetId: String

    init() {}

    init(widgetId: String) {
      self.widgetId = widgetId
    }

    func perform() async throws -> some IntentResult {
      WidgetCenter.shared.reloadTimelines(ofKind: VoltraWidgetKind.kind(for: widgetId))
      return .result()
    }
  }

  let voltraDynamicWidgetRetryButton: VoltraDynamicWidgetRetryButton? = {
    if #available(iOS 17.0, *) {
      return { widgetId, label in
        AnyView(Button(intent: VoltraDynamicWidgetRetryIntent(widgetId: widgetId)) { label }.buttonStyle(.plain))
      }
    }
    return nil
  }()
`

/**
 * Generates the VoltraWidgetBundle.swift file content with configured widgets
 */
function generateWidgetBundleSwift(
  widgets: DetectedIOSWidget[],
  liveActivities: IOSDynamicLiveActivityConfig[] = []
): string {
  // Generate widget structs
  const emittedTypes = new Set<string>()
  const widgetStructs = widgets.map((w) => generateWidgetStruct(w, emittedTypes)).join('\n\n')

  // AppIntent widgets are iOS 17+, so their bundle entries are gated behind #available.
  const appIntentWidgets = widgets.filter(widgetUsesAppIntent)
  const plainWidgets = widgets.filter((w) => !widgetUsesAppIntent(w))
  const plainInstances = plainWidgets.map((w) => `VoltraWidget_${w.id}()`).join('\n    ')
  const appIntentInstances =
    appIntentWidgets.length > 0
      ? `if #available(iOS 17.0, *) {\n      ${appIntentWidgets
          .map((w) => `VoltraWidget_${w.id}()`)
          .join('\n      ')}\n    }`
      : ''
  const dynamicLiveActivityInstances = generateDynamicLiveActivityWidgetInstances(liveActivities)
  const widgetInstances = [plainInstances, appIntentInstances, dynamicLiveActivityInstances]
    .filter(Boolean)
    .join('\n    ')
  const widgetSectionTitle =
    liveActivities.length > 0 ? 'Home Screen Widgets and Dynamic Live Activities' : 'Home Screen Widgets'

  const needsFoundation = widgets.some(widgetUsesGalleryLocalization)
  const foundationImport = needsFoundation ? 'import Foundation\n' : ''
  const hasDynamicWidgets = widgets.some((w) => w.clientRendered)
  const appIntentsImport = appIntentWidgets.length > 0 || hasDynamicWidgets ? 'import AppIntents\n' : ''
  const retryHelper = hasDynamicWidgets ? `\n${DYNAMIC_WIDGET_RETRY_SWIFT}\n` : ''

  return dedent`
    //
    //  VoltraWidgetBundle.swift
    //
    //  Auto-generated by Voltra config plugin.
    //  This file defines which Voltra widgets are available in your app.
    //

    ${foundationImport}${appIntentsImport}import SwiftUI
    import WidgetKit
    import VoltraWidgetRuntime

    @main
    struct VoltraWidgetBundle: WidgetBundle {
      var body: some Widget {
        // Live Activity (with Watch/CarPlay support)
        VoltraWidget()

        // ${widgetSectionTitle}
        ${widgetInstances}
      }
    }

    // MARK: - Home Screen Widget Definitions

    ${widgetStructs}
    ${retryHelper}
  `
}

/**
 * Generates the VoltraWidgetBundle.swift file content when no Home Screen widgets or Dynamic
 * Live Activities are configured. Keep this legacy output stable for existing projects.
 */
function generateDefaultWidgetBundleSwift(): string {
  return dedent`
    //
    //  VoltraWidgetBundle.swift
    //
    //  This file defines which Voltra widgets are available in your app.
    //  You can customize which widgets to include by adding or removing them below.
    //

    import SwiftUI
    import WidgetKit
    import VoltraWidgetRuntime  // Import Voltra widgets

    @main
    struct VoltraWidgetBundle: WidgetBundle {
      var body: some Widget {
        // Live Activity (with Watch/CarPlay support)
        VoltraWidget()
      }
    }
  `
}

// ============================================================================
// Initial States
// ============================================================================

/**
 * Generates Swift code that bundles pre-rendered widget initial states (per locale when configured).
 */
function generateInitialStatesSwift(prerenderedStates: PrerenderedWidgetStates): string {
  if (prerenderedStates.size === 0) {
    return generateEmptyInitialStatesSwift()
  }

  const widgetEntries = Array.from(prerenderedStates.entries())
    .map(([widgetId, perLocale]) => {
      const localeEntries = Array.from(perLocale.entries())
        .map(([localeKey, json]) => {
          const delimiter = getSwiftRawStringDelimiter(json)
          return `"${escapeForSwiftStringLiteral(localeKey)}": ${delimiter}"${json}"${delimiter}`
        })
        .join(',\n        ')
      return `"${widgetId}": [\n        ${localeEntries}\n      ]`
    })
    .join(',\n    ')

  return dedent`
    //
    //  VoltraWidgetInitialStates.swift
    //
    //  Auto-generated by Voltra config plugin.
    //  Contains pre-rendered initial states for home screen widgets.
    //

    import Foundation

    ${GENERATED_INITIAL_STATE_LOCALE_HELPER}

    public enum VoltraWidgetInitialStates {
      private static let bundledLocalizedStates: [String: [String: String]] = [
        ${widgetEntries}
      ]

      /// Get the bundled initial state JSON for a widget, matching the device locale when multiple locales were built.
      /// Returns nil if no initial state was configured for the widget.
      public static func getInitialState(for widgetId: String) -> Data? {
        guard let perLocale = bundledLocalizedStates[widgetId] else { return nil }
        let tags = VoltraGeneratedInitialStateLocale.preferredLanguageTags()
        guard let jsonString = VoltraGeneratedInitialStateLocale.pickJson(from: perLocale, preferredLanguages: tags) else {
          return nil
        }
        return jsonString.data(using: .utf8)
      }
    }
  `
}

/**
 * Generates empty Swift code when no widgets have initial states configured.
 */
function generateEmptyInitialStatesSwift(): string {
  return dedent`
    //
    //  VoltraWidgetInitialStates.swift
    //
    //  Auto-generated by Voltra config plugin.
    //  No widget initial states configured.
    //

    import Foundation

    public enum VoltraWidgetInitialStates {
      /// Get the bundled initial state JSON for a widget.
      /// Always returns nil since no initial states are configured.
      public static func getInitialState(for widgetId: String) -> Data? {
        return nil
      }
    }
  `
}

/**
 * Determines the appropriate Swift raw string delimiter for a given string.
 * Counts the maximum consecutive '#' characters after a '"' in the content
 * and returns a delimiter with one more '#' than that maximum.
 *
 * For example:
 * - Content has no '"#' → returns '#'
 * - Content has '"#' (1 hash) → returns '##'
 * - Content has '"##' (2 hashes) → returns '###'
 */
function getSwiftRawStringDelimiter(str: string): string {
  // Find all sequences of '#' that follow a '"'
  const matches = str.match(/"#+/g)

  if (!matches) {
    return '#'
  }

  // Find the maximum number of consecutive '#' after a '"'
  const maxHashes = Math.max(...matches.map((m) => m.length - 1)) // -1 to exclude the '"'
  return '#'.repeat(maxHashes + 1)
}

export const __test__ = {
  generateInitialStatesSwift,
  generateWidgetBundleSwift,
  generateDynamicLiveActivityTypesSwift,
  generateDynamicLiveActivitiesSwift,
}
