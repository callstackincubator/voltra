import Foundation
import os

/// Errors that can occur during widget persistence operations.
public enum WidgetError: Error, LocalizedError {
  case appGroupNotConfigured
  case userDefaultsUnavailable

  public var errorDescription: String? {
    switch self {
    case .appGroupNotConfigured:
      return "App Group not configured. Set 'groupIdentifier' in the Voltra config plugin to use widgets."
    case .userDefaultsUnavailable:
      return "Unable to access UserDefaults for the app group."
    }
  }
}

/// Low-level UserDefaults CRUD for widget keys.
/// Shared between the app target (write/clear) and the widget extension target (read).
///
/// Write methods throw `WidgetError` to surface configuration problems to the caller.
/// Read and remove methods are non-throwing: they return nil / no-op when the app group
/// is not configured, since the widget extension has no way to propagate errors.
public enum VoltraWidgetDefaults {
  // MARK: - Read

  public static func widgetJson(for widgetId: String) -> String? {
    try? resolvedDefaults().string(forKey: VoltraStorageKeys.widgetJson(widgetId))
  }

  public static func deepLinkUrl(for widgetId: String) -> String? {
    try? resolvedDefaults().string(forKey: VoltraStorageKeys.widgetDeepLinkUrl(widgetId))
  }

  public static func timelineString(for widgetId: String) -> String? {
    try? resolvedDefaults().string(forKey: VoltraStorageKeys.widgetTimeline(widgetId))
  }

  /// Metro dev-server base URL relayed from the app (DEBUG). Read by the client-widget runtime;
  /// nil falls back to localhost.
  public static func devServerURL() -> String? {
    try? resolvedDefaults().string(forKey: VoltraStorageKeys.devServerURL)
  }

  /// The app's language override for Dynamic Widgets and Dynamic Live Activities
  /// (`env.appLocale`). nil when none is set or the app group is not configured.
  public static func dynamicWidgetLocale() -> String? {
    guard let tag = try? resolvedDefaults().string(forKey: VoltraStorageKeys.dynamicWidgetLocale),
          !tag.isEmpty
    else {
      return nil
    }
    return tag
  }

  /// The choices the app last set with `setWidgetParameterOptions` for a `dynamicOptions` Edit
  /// Widget parameter, in the app's order. Empty when it has set none, or without an App Group.
  public static func widgetParameterOptions(widgetId: String, parameter: String) -> [WidgetParameterOption] {
    guard let defaults = try? resolvedDefaults() else { return [] }
    return storedParameterOptions(widgetId: widgetId, in: defaults)[parameter] ?? []
  }

  /// The choices the app last set for a named entity, shared by every widget that declares it.
  public static func entityParameterOptions(entityName: String) -> [WidgetParameterOption] {
    guard let json = try? resolvedDefaults().string(forKey: VoltraStorageKeys.entityParameterOptions(entityName))
    else { return [] }
    return (try? JSONDecoder().decode([WidgetParameterOption].self, from: Data(json.utf8))) ?? []
  }

  // MARK: - Write

  public static func setWidgetJson(_ json: String, for widgetId: String, deepLinkUrl: String?) throws {
    let defaults = try resolvedDefaults()

    let dataSize = json.utf8.count
    if dataSize > VoltraConstants.widgetJsonWarningSizeBytes {
      VoltraLogger.storage.warning("Large widget payload for '\(widgetId)': \(dataSize) bytes (threshold: \(VoltraConstants.widgetJsonWarningSizeBytes) bytes)")
    }

    defaults.set(json, forKey: VoltraStorageKeys.widgetJson(widgetId))

    if let url = deepLinkUrl, !url.isEmpty {
      defaults.set(url, forKey: VoltraStorageKeys.widgetDeepLinkUrl(widgetId))
    } else {
      defaults.removeObject(forKey: VoltraStorageKeys.widgetDeepLinkUrl(widgetId))
    }

    defaults.synchronize()
  }

  public static func setTimeline(_ timeline: String, for widgetId: String) throws {
    let defaults = try resolvedDefaults()

    let dataSize = timeline.utf8.count
    if dataSize > VoltraConstants.timelineWarningSizeBytes {
      VoltraLogger.storage.warning("Large timeline for '\(widgetId)': \(dataSize) bytes (threshold: \(VoltraConstants.timelineWarningSizeBytes) bytes)")
    }

    defaults.set(timeline, forKey: VoltraStorageKeys.widgetTimeline(widgetId))
    defaults.synchronize()
  }

  /// Relay the Metro dev-server base URL to the widget extension (DEBUG). Best-effort: a missing
  /// app group just leaves the extension on its localhost fallback.
  public static func setDevServerURL(_ url: String) {
    guard let defaults = try? resolvedDefaults() else { return }
    defaults.set(url, forKey: VoltraStorageKeys.devServerURL)
    defaults.synchronize()
  }

  /// Stores (or, with nil, clears) the app's language override for Dynamic Widgets. Throws
  /// `WidgetError.appGroupNotConfigured` without a `groupIdentifier`, since the extension could
  /// never read the value.
  public static func setDynamicWidgetLocale(_ tag: String?) throws {
    let defaults = try resolvedDefaults()
    if let tag, !tag.isEmpty {
      defaults.set(tag, forKey: VoltraStorageKeys.dynamicWidgetLocale)
    } else {
      defaults.removeObject(forKey: VoltraStorageKeys.dynamicWidgetLocale)
    }
    defaults.synchronize()
  }

  /// Stores the choices of a `dynamicOptions` Edit Widget parameter, read by the generated
  /// `EntityQuery` in the widget extension. Throws `WidgetError.appGroupNotConfigured` without a
  /// `groupIdentifier`, since the extension could never read them.
  public static func setWidgetParameterOptions(_ options: [WidgetParameterOption], widgetId: String, parameter: String) throws {
    let defaults = try resolvedDefaults()
    // Read-modify-write of one key per widget: two calls for different parameters must not drop each other's.
    parameterOptionsLock.lock()
    defer { parameterOptionsLock.unlock() }
    var stored = storedParameterOptions(widgetId: widgetId, in: defaults)
    stored[parameter] = options
    let data = try JSONEncoder().encode(stored)
    defaults.set(String(decoding: data, as: UTF8.self), forKey: VoltraStorageKeys.widgetParameterOptions(widgetId))
    defaults.synchronize()
  }

  private static let parameterOptionsLock = NSLock()

  public static func setEntityParameterOptions(_ options: [WidgetParameterOption], entityName: String) throws {
    let defaults = try resolvedDefaults()
    let data = try JSONEncoder().encode(options)
    defaults.set(String(decoding: data, as: UTF8.self), forKey: VoltraStorageKeys.entityParameterOptions(entityName))
    defaults.synchronize()
  }

  // MARK: - Remove

  /// Removes all persisted data (json, deepLinkUrl, timeline, Dynamic Widget props) for a single widget.
  /// This is the single source of truth for which keys exist per widget.
  public static func removeAllData(for widgetId: String) {
    guard let defaults = try? resolvedDefaults() else { return }
    defaults.removeObject(forKey: VoltraStorageKeys.widgetJson(widgetId))
    defaults.removeObject(forKey: VoltraStorageKeys.widgetDeepLinkUrl(widgetId))
    defaults.removeObject(forKey: VoltraStorageKeys.widgetTimeline(widgetId))
    let dynamicWidgetPropsStore = DynamicWidgetPropsStore(
      storage: DynamicWidgetPropsUserDefaultsStorage(userDefaults: defaults)
    )
    try? dynamicWidgetPropsStore.clearDynamicWidgetProps(for: widgetId)
    // Content the app cleared must not come back as a "last good render" after a later failure.
    DynamicWidgetLastGoodStore.shared?.remove(widgetId: widgetId)
    defaults.synchronize()
  }

  public static func removeTimeline(for widgetId: String) {
    guard let defaults = try? resolvedDefaults() else { return }
    defaults.removeObject(forKey: VoltraStorageKeys.widgetTimeline(widgetId))
    defaults.synchronize()
  }

  /// Removes all persisted data for every widget listed in the app's Info.plist.
  public static func removeAllWidgets() {
    guard let defaults = try? resolvedDefaults() else { return }
    let dynamicWidgetPropsStore = DynamicWidgetPropsStore(
      storage: DynamicWidgetPropsUserDefaultsStorage(userDefaults: defaults)
    )
    let widgetIds = Bundle.main.object(forInfoDictionaryKey: VoltraStorageKeys.widgetIds) as? [String] ?? []
    for widgetId in widgetIds {
      defaults.removeObject(forKey: VoltraStorageKeys.widgetJson(widgetId))
      defaults.removeObject(forKey: VoltraStorageKeys.widgetDeepLinkUrl(widgetId))
      defaults.removeObject(forKey: VoltraStorageKeys.widgetTimeline(widgetId))
      try? dynamicWidgetPropsStore.clearDynamicWidgetProps(for: widgetId)
      DynamicWidgetLastGoodStore.shared?.remove(widgetId: widgetId)
    }
    defaults.synchronize()
  }

  /// Removes the app's `dynamicOptions` choices for one widget, or for every widget and named entity
  /// with nil. A named entity's choices stay when one widget is cleared, since the other widgets
  /// that declare it still show them.
  /// Called by `clearWidget` / `clearAllWidgets` only: the choices are the user's, so they go on
  /// logout, but the orphan cleanup must keep them for a widget that has not been placed yet.
  public static func removeParameterOptions(for widgetId: String?) {
    guard let defaults = try? resolvedDefaults() else { return }
    let widgetIds = widgetId.map { [$0] }
      ?? Bundle.main.object(forInfoDictionaryKey: VoltraStorageKeys.widgetIds) as? [String] ?? []
    parameterOptionsLock.lock()
    defer { parameterOptionsLock.unlock() }
    for id in widgetIds {
      defaults.removeObject(forKey: VoltraStorageKeys.widgetParameterOptions(id))
    }
    if widgetId == nil {
      let parameterEntities = Bundle.main.object(forInfoDictionaryKey: VoltraStorageKeys.dynamicWidgetParameterEntities)
        as? [String: [String: String]] ?? [:]
      for entityName in Set(parameterEntities.values.flatMap(\.values)) {
        defaults.removeObject(forKey: VoltraStorageKeys.entityParameterOptions(entityName))
      }
    }
    defaults.synchronize()
  }

  // MARK: - Private

  private static func storedParameterOptions(widgetId: String, in defaults: UserDefaults) -> [String: [WidgetParameterOption]] {
    guard let json = defaults.string(forKey: VoltraStorageKeys.widgetParameterOptions(widgetId)) else { return [:] }
    return (try? JSONDecoder().decode([String: [WidgetParameterOption]].self, from: Data(json.utf8))) ?? [:]
  }

  private static func resolvedDefaults() throws -> UserDefaults {
    guard let groupId = VoltraConfig.groupIdentifier() else {
      throw WidgetError.appGroupNotConfigured
    }
    guard let defaults = UserDefaults(suiteName: groupId) else {
      throw WidgetError.userDefaultsUnavailable
    }
    return defaults
  }
}
