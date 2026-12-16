import Foundation

/// Numeric thresholds and configuration values used across Voltra targets
public enum VoltraConstants {
  public static let maxPayloadSizeBytes = 4096
  public static let compressedPayloadSafeBudget = 3345
  public static let widgetJsonWarningSizeBytes = 50000
  public static let timelineWarningSizeBytes = 100_000
}

/// All UserDefaults keys and Info.plist key names used across Voltra targets
public enum VoltraStorageKeys {
  // MARK: - UserDefaults keys (shared: app + widget targets)

  public static func widgetJson(_ widgetId: String) -> String {
    "Voltra_Widget_JSON_\(widgetId)"
  }

  public static func widgetDeepLinkUrl(_ widgetId: String) -> String {
    "Voltra_Widget_DeepLinkURL_\(widgetId)"
  }

  public static func widgetTimeline(_ widgetId: String) -> String {
    "Voltra_Widget_Timeline_\(widgetId)"
  }

  public static func widgetServerUrl(_ widgetId: String) -> String {
    "Voltra_Widget_ServerUrl_\(widgetId)"
  }

  /// Choices the app supplied for a widget's `dynamicOptions` Edit Widget parameters, as JSON
  /// `{ "<parameter>": [{ "value": ..., "title": ... }] }`. One key per widget, so no widget and
  /// parameter pair can share a key with another.
  public static func widgetParameterOptions(_ widgetId: String) -> String {
    "Voltra_Widget_ParameterOptions_\(widgetId)"
  }

  /// Choices the app supplied for a named `entityName`, as a JSON array of `{ "value", "title" }`.
  /// Every widget that declares the entity reads this one key. Entity names are Swift type names,
  /// so no two entities share a key.
  public static func entityParameterOptions(_ entityName: String) -> String {
    "Voltra_Entity_ParameterOptions_\(entityName)"
  }

  public static func dynamicWidgetPropsV1(_ dynamicWidgetId: String) -> String {
    "Voltra_DynamicWidget_Props_v1_\(dynamicWidgetId)"
  }

  /// One placement's own props slot (ADR 0007), keyed by `WidgetScope.Instance.storageKey`
  /// (`<widgetId>#<key>`).
  public static func dynamicWidgetInstancePropsV1(_ storageKey: String) -> String {
    "Voltra_DynamicWidget_Props_v1_\(storageKey)"
  }

  /// The set of instance keys `dynamicWidgetId` has ever committed props into, so a widget-level
  /// clear (or logout) can drop every instance slot without enumerating placements.
  public static func dynamicWidgetPropsInstanceIndexV1(_ dynamicWidgetId: String) -> String {
    "Voltra_DynamicWidget_Props_Instances_v1_\(dynamicWidgetId)"
  }

  // MARK: - Prefixes / kind identifiers

  public static let widgetKindPrefix = "Voltra_Widget_"

  /// Metro dev-server base URL, relayed app → widget extension (DEBUG only). The extension is
  /// React-free, so it can't resolve the URL itself; the app writes the URL it loaded its JS
  /// bundle from, falling back to RCTBundleURLProvider.
  public static let devServerURL = "Voltra_DevServerURL"

  /// BCP-47 tag the app chose with `setDynamicWidgetLocale`, surfaced to widgets as
  /// `env.appLocale` (ADR 0009 §3). Absent when the app has not set one.
  public static let dynamicWidgetLocale = "Voltra_DynamicWidgetLocale"

  // MARK: - Info.plist keys

  public static let widgetIds = "Voltra_WidgetIds"
  /// `{ widgetId: kind }` for widgets that pin a custom WidgetKit kind (plugin `kind` option)
  public static let widgetKinds = "Voltra_WidgetKinds"
  /// `{ widgetId: [parameter] }`: every Dynamic Widget with its `dynamicOptions` parameter names
  public static let dynamicWidgetParameters = "Voltra_DynamicWidgetParameters"
  /// `{ widgetId: { parameter: entityName } }`: the `dynamicOptions` parameters that name their entity
  public static let dynamicWidgetParameterEntities = "Voltra_DynamicWidgetParameterEntities"
  public static let enablePushNotifications = "Voltra_EnablePushNotifications"
  public static let widgetServerUrls = "Voltra_WidgetServerUrls"
  public static let widgetServerIntervals = "Voltra_WidgetServerIntervals"
  public static let widgetServerRefresh = "Voltra_WidgetServerRefresh"
  public static let appGroupIdentifier = "Voltra_AppGroupIdentifier"
  public static let legacyAppGroupIdentifier = "AppGroupIdentifier"
  public static let keychainGroup = "Voltra_KeychainGroup"
  public static let voltraVersion = "Voltra_Version"
}
