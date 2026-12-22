import { isDeepStrictEqual } from 'util'

import {
  validateHomeScreenWidgetId,
  validateInitialStatePath,
  validateWidgetConfigurationCopy,
  validateWidgetEntry,
  validateWidgetLabel,
  validateWidgetServerUpdate,
} from '@use-voltra/expo-plugin'

import { iosServerUpdateRules } from './ios/serverUpdate'
import { getDynamicLiveActivityAttributesType } from '@use-voltra/expo-plugin'

import { widgetKind } from './constants'
import type {
  AppIntentParameter,
  IOSConfigPluginProps,
  IOSDynamicLiveActivityConfig,
  IOSWidgetConfig,
  IOSWidgetFamily,
} from './types'

const VALID_FAMILIES: Set<IOSWidgetFamily> = new Set([
  'systemSmall',
  'systemMedium',
  'systemLarge',
  'systemExtraLarge',
  'accessoryCircular',
  'accessoryRectangular',
  'accessoryInline',
])
const DYNAMIC_LIVE_ACTIVITY_ID_PATTERN = /^[a-zA-Z0-9_]+$/
const SWIFT_TYPE_NAME_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_]*$/
// The Swift compiler rejects keywords and names that clash with the types the generated Swift uses;
// names starting with `Voltra` are Voltra's own generated and runtime types.
const SWIFT_TYPE_NAME_RULE =
  "must start with a letter or underscore, contain only letters, digits and underscores, and not start with 'Voltra'"

export function validateIOSDynamicLiveActivityConfig(
  liveActivity: IOSDynamicLiveActivityConfig,
  projectRoot?: string
): void {
  if (!liveActivity.id || typeof liveActivity.id !== 'string') {
    throw new Error('Dynamic Live Activity ID is required and must be a string')
  }

  if (!DYNAMIC_LIVE_ACTIVITY_ID_PATTERN.test(liveActivity.id)) {
    throw new Error(
      `Dynamic Live Activity ID '${liveActivity.id}' is invalid. ` +
        'It must be non-empty and contain only alphanumeric characters and underscores.'
    )
  }

  validateWidgetEntry(liveActivity.entry, liveActivity.id, projectRoot)
}

export function validateIOSWidgetConfig(widget: IOSWidgetConfig, projectRoot?: string): void {
  validateHomeScreenWidgetId(widget.id)
  if (widget.kind !== undefined && (typeof widget.kind !== 'string' || widget.kind.trim() === '')) {
    throw new Error(`Widget '${widget.id}': kind must be a non-empty string`)
  }
  validateWidgetLabel(widget.displayName, widget.id, 'displayName')
  validateWidgetLabel(widget.description, widget.id, 'description')
  validateInitialStatePath(widget.initialStatePath, widget.id, projectRoot)

  if (widget.entry !== undefined) {
    validateWidgetEntry(widget.entry, widget.id, projectRoot)
  }

  validateWidgetServerUpdate(widget.serverUpdate, widget.id, iosServerUpdateRules(widget))
  validateWidgetConfigurationCopy(widget, { requireParameterTitle: true })
  validateAppIntentTypeNames(widget)

  if (widget.supportedFamilies) {
    if (!Array.isArray(widget.supportedFamilies)) {
      throw new Error(`Widget '${widget.id}': supportedFamilies must be an array`)
    }

    for (const family of widget.supportedFamilies) {
      if (!VALID_FAMILIES.has(family)) {
        throw new Error(
          `Widget '${widget.id}': Invalid widget family '${family}'. ` +
            `Valid families are: ${Array.from(VALID_FAMILIES).join(', ')}`
        )
      }
    }
  }
}

/** `intentName` and `entityName` become Swift type names in the generated widget extension. */
function validateAppIntentTypeNames(widget: IOSWidgetConfig): void {
  const { intentName, parameters = [] } = widget.appIntent ?? {}
  if (intentName !== undefined && !isSwiftTypeName(intentName)) {
    throw new Error(`Widget '${widget.id}': appIntent.intentName ${SWIFT_TYPE_NAME_RULE}`)
  }
  for (const { name, dynamicOptions, entityName } of parameters) {
    if (entityName !== undefined && dynamicOptions !== true) {
      throw new Error(`Widget '${widget.id}': appIntent parameter '${name}' entityName needs dynamicOptions`)
    }
    if (entityName !== undefined && !isSwiftTypeName(entityName)) {
      throw new Error(`Widget '${widget.id}': appIntent parameter '${name}' entityName ${SWIFT_TYPE_NAME_RULE}`)
    }
  }
}

function isSwiftTypeName(value: unknown): boolean {
  return typeof value === 'string' && SWIFT_TYPE_NAME_PATTERN.test(value) && !value.startsWith('Voltra')
}

/**
 * Widgets share an intent or entity by naming it the same, and the Swift generator emits each name
 * once, from the first widget that uses it (`claimSwiftType`). So a name has to mean one type: a
 * shared intent the same parameters, and no name two kinds of type. A shared entity's choices are
 * stored under its name; its placeholder decides how every widget reads it, so that must match too.
 */
function validateSharedSwiftTypeNames(widgets: IOSWidgetConfig[]): void {
  const intents = new Map<string, { widgetId: string; parameters: AppIntentParameter[] }>()
  const entities = new Map<string, { widgetId: string; placeholder: AppIntentParameter['placeholder'] }>()

  for (const widget of widgets) {
    const { intentName, parameters = [] } = widget.appIntent ?? {}
    if (intentName !== undefined) {
      const first = intents.get(intentName)
      // The shared intent is generated from the first widget, so any difference would be dropped.
      if (first && !isDeepStrictEqual(first.parameters, parameters)) {
        throw new Error(
          `Widgets '${first.widgetId}' and '${widget.id}' share appIntent.intentName '${intentName}', so they must declare the same parameters`
        )
      }
      // Without an entityName each widget would name its own entity, while the shared intent uses the first one's.
      const unnamed = parameters.find((parameter) => parameter.dynamicOptions && parameter.entityName === undefined)
      if (first && unnamed) {
        throw new Error(
          `Widgets '${first.widgetId}' and '${widget.id}' share appIntent.intentName '${intentName}', so dynamicOptions parameter '${unnamed.name}' needs an entityName`
        )
      }
      if (!first) {
        intents.set(intentName, { widgetId: widget.id, parameters })
      }
    }

    for (const { entityName, placeholder } of parameters) {
      if (entityName === undefined) {
        continue
      }
      const first = entities.get(entityName)
      if (first && !isDeepStrictEqual(first.placeholder, placeholder)) {
        throw new Error(
          `Widgets '${first.widgetId}' and '${widget.id}' share entityName '${entityName}', so they must declare the same placeholder`
        )
      }
      if (!first) {
        entities.set(entityName, { widgetId: widget.id, placeholder })
      }
    }
  }

  for (const entityName of entities.keys()) {
    const query = `${entityName}Query`
    if (intents.has(entityName) || intents.has(query) || entities.has(query)) {
      throw new Error(
        `entityName '${entityName}' generates the types '${entityName}' and '${query}', and another intentName or entityName uses one of them`
      )
    }
  }
}

export function validateIOSConfigPluginProps(props: IOSConfigPluginProps, projectRoot?: string): void {
  if (props.groupIdentifier !== undefined) {
    if (typeof props.groupIdentifier !== 'string') {
      throw new Error('groupIdentifier must be a string')
    }

    if (!props.groupIdentifier.startsWith('group.')) {
      throw new Error(`groupIdentifier '${props.groupIdentifier}' must start with 'group.'`)
    }
  }

  if (props.widgets !== undefined) {
    if (!Array.isArray(props.widgets)) {
      throw new Error('widgets must be an array')
    }

    const seenIds = new Set<string>()
    const seenKinds = new Set<string>()
    for (const widget of props.widgets) {
      validateIOSWidgetConfig(widget, projectRoot)

      // A server-driven Dynamic Widget commits fetched props to the App Group so the widget
      // extension can read them. Without one it would fetch and have nowhere to put the result.
      if (widget.entry !== undefined && widget.serverUpdate !== undefined && !props.groupIdentifier) {
        throw new Error(
          `Widget '${widget.id}' has both entry and serverUpdate, which requires groupIdentifier ` +
            'so fetched props can be shared with the widget extension.'
        )
      }

      if (seenIds.has(widget.id)) {
        throw new Error(`Duplicate widget ID: '${widget.id}'`)
      }
      seenIds.add(widget.id)

      const kind = widgetKind(widget)
      if (seenKinds.has(kind)) {
        throw new Error(`Duplicate widget kind: '${kind}'`)
      }
      seenKinds.add(kind)
    }

    validateSharedSwiftTypeNames(props.widgets)
  }

  if (props.liveActivities !== undefined) {
    if (!Array.isArray(props.liveActivities)) {
      throw new Error('liveActivities must be an array')
    }

    if (props.liveActivities.length > 0 && !props.groupIdentifier) {
      throw new Error('groupIdentifier is required when liveActivities is non-empty')
    }

    const seenIds = new Set<string>()
    const seenAttributesTypes = new Map<string, string>()
    for (const liveActivity of props.liveActivities) {
      validateIOSDynamicLiveActivityConfig(liveActivity, projectRoot)

      if (seenIds.has(liveActivity.id)) {
        throw new Error(`Duplicate Dynamic Live Activity ID: '${liveActivity.id}'`)
      }
      seenIds.add(liveActivity.id)

      const attributesType = getDynamicLiveActivityAttributesType(liveActivity.id)
      const conflictingId = seenAttributesTypes.get(attributesType)
      if (conflictingId) {
        throw new Error(
          `Dynamic Live Activity IDs '${conflictingId}' and '${liveActivity.id}' generate the same ActivityKit attributes type '${attributesType}'`
        )
      }
      seenAttributesTypes.set(attributesType, liveActivity.id)
    }
  }
}
