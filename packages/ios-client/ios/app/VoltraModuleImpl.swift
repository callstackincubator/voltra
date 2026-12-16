import ActivityKit
import Compression
import Foundation
import os
import React
import UIKit

@objc(VoltraHeadlessState)
public final class VoltraHeadlessState: NSObject {
  static let shared = VoltraHeadlessState()

  private let lock = NSLock()
  private var launchedHeadless: Bool?

  @objc(captureLaunchState:)
  public static func captureLaunchState(_ launchedHeadless: Bool) {
    shared.capture(launchedHeadless)
  }

  override private init() {
    super.init()
  }

  func isHeadless() -> Bool {
    lock.lock()
    defer { lock.unlock() }

    return launchedHeadless ?? VoltraHeadlessState.isApplicationInBackground()
  }

  func clear() {
    lock.lock()
    launchedHeadless = false
    lock.unlock()
  }

  private func capture(_ launchedHeadless: Bool) {
    lock.lock()
    self.launchedHeadless = launchedHeadless
    lock.unlock()
  }

  private static func isApplicationInBackground() -> Bool {
    let readState = {
      UIApplication.shared.applicationState == .background
    }

    if Thread.isMainThread {
      return readState()
    }

    return DispatchQueue.main.sync(execute: readState)
  }
}

/// Implementation details for VoltraModule to keep the main module file clean
public class VoltraModuleImpl {
  private let liveActivityService = VoltraLiveActivityService()
  /// Written by `startMonitoring`/`stopMonitoring` and read by bridge calls on other threads.
  private var eventSubscription: UUID?
  private let eventSubscriptionLock = NSLock()

  private var currentEventSubscription: UUID? {
    eventSubscriptionLock.lock()
    defer { eventSubscriptionLock.unlock() }
    return eventSubscription
  }

  /// The URL React Native loaded the JS bundle from, read when the dev-server URL is relayed.
  private let bundleURLProvider: () -> URL?

  public init(bundleURLProvider: @escaping () -> URL?) {
    self.bundleURLProvider = bundleURLProvider
    // Clean up data for widgets that are no longer installed
    VoltraWidgetService.cleanupOrphanedData()
    #if DEBUG
      syncDevServerURL()
    #endif
  }

  #if DEBUG
    /// Relay the Metro dev-server base URL to the widget extension through the app group. The
    /// extension is React-free, so the app resolves it and the extension reads it — fixing the case
    /// where Metro isn't on localhost:8081 (custom port, LAN dev server, physical device).
    /// The loaded bundle's URL comes first: RCTBundleURLProvider only guesses, from
    /// `RCT_METRO_PORT`, which prebuilt React Native core fixes at 8081, so it misses a dev client
    /// that loaded from another port and picks up whatever other Metro runs on 8081.
    private func syncDevServerURL() {
      guard
        let url = bundleURLProvider()
        ?? RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index"),
        let scheme = url.scheme,
        let host = url.host
      else { return }
      let port = url.port.map { ":\($0)" } ?? ""
      VoltraWidgetDefaults.setDevServerURL("\(scheme)://\(host)\(port)")
    }
  #endif

  func isHeadless() -> Bool {
    VoltraHeadlessState.shared.isHeadless()
  }

  func clearHeadless() {
    VoltraHeadlessState.shared.clear()
  }

  func drainDynamicLiveActivityRenderFailures() {
    VoltraEventBus.shared.drainDynamicLiveActivityRenderFailures()
  }

  func setDynamicLiveActivityRenderFailureListenerActive(_ active: Bool) {
    guard let token = currentEventSubscription else { return }
    VoltraEventBus.shared.setDynamicLiveActivityRenderFailureListenerActive(active, for: token)
  }

  func popInteractions(sources: [String]?) -> [[String: Any]] {
    VoltraEventBus.shared.popInteractions(sources: sources.map(Set.init))
  }

  func restoreInteractions(_ interactions: [[String: Any]]) {
    VoltraEventBus.shared.restoreInteractions(interactions)
  }

  var pushNotificationsEnabled: Bool {
    // Support both keys for compatibility with older plugin and new Voltra naming
    let main = Bundle.main
    return main.object(forInfoDictionaryKey: VoltraStorageKeys.enablePushNotifications) as? Bool ?? false
  }

  // MARK: - Lifecycle & Monitoring

  func startMonitoring(handler: @escaping (String, [String: Any]) -> Void) {
    let token = VoltraEventBus.shared.subscribe(handler: handler)
    eventSubscriptionLock.lock()
    let previous = eventSubscription
    eventSubscription = token
    eventSubscriptionLock.unlock()
    if let previous {
      VoltraEventBus.shared.unsubscribe(previous)
    }
    liveActivityService.startMonitoring(enablePush: pushNotificationsEnabled)
  }

  func stopMonitoring() {
    eventSubscriptionLock.lock()
    let token = eventSubscription
    eventSubscription = nil
    eventSubscriptionLock.unlock()
    if let token {
      VoltraEventBus.shared.unsubscribe(token)
    }
    liveActivityService.stopMonitoring()
  }

  // MARK: - Live Activities

  func startLiveActivity(jsonString: String, options: StartVoltraOptions?) async throws -> String {
    guard #available(iOS 16.4, *) else { throw VoltraErrors.unsupportedOS }
    guard VoltraLiveActivityService.areActivitiesEnabled() else {
      throw VoltraErrors.liveActivitiesNotEnabled
    }

    do {
      // Compress JSON using brotli level 2
      let compressedJson = try BrotliCompression.compress(jsonString: jsonString)
      try validatePayloadSize(compressedJson, operation: "start")

      let activityName = options?.activityName?.trimmingCharacters(in: .whitespacesAndNewlines)

      // Extract staleDate and relevanceScore from options
      let staleDate: Date? = {
        if let staleDateMs = options?.staleDate?.doubleValue {
          return Date(timeIntervalSince1970: staleDateMs / 1000.0)
        }
        return nil
      }()
      let relevanceScore: Double = options?.relevanceScore?.doubleValue ?? 0.0

      let pushType = try resolvePushType(channelId: options?.channelId)

      // Create request struct with compressed JSON
      let createRequest = CreateActivityRequest(
        activityId: activityName,
        deepLinkUrl: options?.deepLinkUrl,
        jsonString: compressedJson,
        staleDate: staleDate,
        relevanceScore: relevanceScore,
        pushType: pushType,
        endExistingWithSameName: true
      )

      // Create activity using service
      return try await liveActivityService.createActivity(createRequest)
    } catch {
      VoltraLogger.module.error("startLiveActivity failed: \(error)")
      throw mapError(error)
    }
  }

  func updateLiveActivity(activityId: String, jsonString: String, options: UpdateVoltraOptions?) async throws {
    guard #available(iOS 16.4, *) else { throw VoltraErrors.unsupportedOS }

    // Compress JSON using brotli level 2
    let compressedJson = try BrotliCompression.compress(jsonString: jsonString)
    try validatePayloadSize(compressedJson, operation: "update")

    // Extract staleDate and relevanceScore from options
    let staleDate: Date? = {
      if let staleDateMs = options?.staleDate?.doubleValue {
        return Date(timeIntervalSince1970: staleDateMs / 1000.0)
      }
      return nil
    }()
    let relevanceScore: Double = options?.relevanceScore?.doubleValue ?? 0.0

    // Create update request struct with compressed JSON
    let updateRequest = UpdateActivityRequest(
      jsonString: compressedJson,
      staleDate: staleDate,
      relevanceScore: relevanceScore
    )

    do {
      try await liveActivityService.updateActivity(byName: activityId, request: updateRequest)
    } catch {
      throw mapError(error)
    }
  }

  func startDynamicLiveActivity(definitionId: String, propsJson: String, options: StartVoltraOptions?) async throws -> String {
    guard #available(iOS 16.4, *) else { throw VoltraErrors.unsupportedOS }
    let name = options?.activityName?.trimmingCharacters(in: .whitespacesAndNewlines)
    let activityName = name?.isEmpty == false ? name! : UUID().uuidString
    do {
      let props = try VoltraDynamicLiveActivityPayloadValidator.decodeProps(propsJson)
      let staleDate = options?.staleDate.map { Date(timeIntervalSince1970: $0.doubleValue / 1000.0) }
      let pushType = try resolvePushType(channelId: options?.channelId)
      let request = VoltraDynamicLiveActivityCreateRequest(
        definitionId: definitionId,
        name: activityName,
        deepLinkUrl: options?.deepLinkUrl,
        props: props,
        staleDate: staleDate,
        relevanceScore: options?.relevanceScore?.doubleValue ?? 0.0,
        pushType: pushType
      )
      return try await liveActivityService.createDynamicActivity(request)
    } catch {
      VoltraLogger.module.error("startDynamicLiveActivity failed: \(error)")
      throw mapError(error)
    }
  }

  func updateDynamicLiveActivity(activityId: String, propsJson: String, options: UpdateVoltraOptions?) async throws {
    guard #available(iOS 16.4, *) else { throw VoltraErrors.unsupportedOS }
    do {
      let props = try VoltraDynamicLiveActivityPayloadValidator.decodeProps(propsJson)
      let staleDate = options?.staleDate.map { Date(timeIntervalSince1970: $0.doubleValue / 1000.0) }
      try await liveActivityService.updateDynamicActivity(
        byName: activityId,
        request: VoltraDynamicLiveActivityUpdateRequest(
          props: props,
          staleDate: staleDate,
          relevanceScore: options?.relevanceScore?.doubleValue ?? 0.0
        )
      )
    } catch {
      throw mapError(error)
    }
  }

  func endLiveActivity(activityId: String, options: EndVoltraOptions?) async throws {
    guard #available(iOS 16.4, *) else { throw VoltraErrors.unsupportedOS }

    // Convert dismissal policy options to ActivityKit type
    let dismissalPolicy = convertToActivityKitDismissalPolicy(options?.dismissalPolicy)

    do {
      try await liveActivityService.endActivity(byName: activityId, dismissalPolicy: dismissalPolicy)
    } catch {
      throw mapError(error)
    }
  }

  func endAllLiveActivities() async throws {
    guard #available(iOS 16.4, *) else { throw VoltraErrors.unsupportedOS }
    await liveActivityService.endAllActivities()
  }

  func getLatestVoltraActivityId() -> String? {
    guard #available(iOS 16.4, *) else { return nil }
    return liveActivityService.latestActivityId()
  }

  func listVoltraActivityIds() -> [String] {
    guard #available(iOS 16.4, *) else { return [] }
    return liveActivityService.getAllActivityReferences().map(\.id)
  }

  func getDynamicLiveActivityDefinitionIds() -> [String] {
    guard #available(iOS 16.4, *) else { return [] }
    return liveActivityService.dynamicLiveActivityDefinitionIds()
  }

  func isLiveActivityActive(name: String) -> Bool {
    guard #available(iOS 16.4, *) else { return false }
    return liveActivityService.isActivityActive(name: name)
  }

  // MARK: - Push State

  /// Without `enablePushNotifications` activities are requested without a push type, so there is
  /// no token the app asked for.
  func getLiveActivityPushTokens() -> [[String: String]] {
    guard pushNotificationsEnabled else { return [] }
    return liveActivityService.pushTokens().map {
      ["activityName": $0.activityName, "pushToken": $0.pushToken]
    }
  }

  func getLiveActivityPushToStartToken() -> String? {
    guard pushNotificationsEnabled else { return nil }
    return liveActivityService.pushToStartToken()
  }

  func areLiveActivitiesEnabled() -> Bool {
    VoltraLiveActivityService.areActivitiesEnabled()
  }

  func reloadLiveActivities(activityNames: [String]?) async throws {
    guard #available(iOS 16.4, *) else { throw VoltraErrors.unsupportedOS }

    let activities = liveActivityService.getAllActivities()

    for activity in activities {
      // If activityNames is provided, only reload those specific activities
      if let names = activityNames, !names.isEmpty {
        guard names.contains(activity.attributes.name) else { continue }
      }

      do {
        let newState = try VoltraAttributes.ContentState(
          uiJsonData: activity.content.state.uiJsonData
        )

        await activity.update(
          ActivityContent(
            state: newState,
            staleDate: nil,
            relevanceScore: 0.0
          )
        )
        VoltraLogger.activity.info("Reloaded Live Activity '\(activity.attributes.name)'")
      } catch {
        VoltraLogger.activity.error("Failed to reload Live Activity '\(activity.attributes.name)': \(error)")
      }
    }
  }

  func reloadDynamicLiveActivities(definitionIds: [String]?) async {
    #if DEBUG
      syncDevServerURL()
    #endif
    await liveActivityService.reloadDynamicActivities(definitionIds: definitionIds)
  }

  // MARK: - Image Preloading

  func preloadImages(images: [PreloadImageOptions]) async throws -> PreloadImagesResult {
    try await VoltraImagePreload.preloadImages(images: images)
  }

  func clearPreloadedImages(keys: [String]?) async {
    await VoltraImagePreload.clearPreloadedImages(keys: keys)
  }

  // MARK: - Widgets

  func updateDynamicWidget(
    dynamicWidgetId: String,
    dynamicWidgetPropsJson: String
  ) async throws {
    let dynamicWidgetUpdater = DynamicWidgetUpdater(
      dynamicWidgetPropsPersistence: DynamicWidgetPropsStore(),
      dynamicWidgetTimelineReload: { dynamicWidgetId in
        // On a server-driven widget the reload below runs getTimeline, which would otherwise
        // fetch and overwrite what was just written. ADR 0002 says the *next scheduled* fetch
        // overwrites app-written props, not the reload the write itself caused.
        if VoltraWidgetServer.isServerDriven(dynamicWidgetId) {
          DynamicWidgetServerPropsStore().noteAppWrite(for: .of(dynamicWidgetId))
        }

        VoltraWidgetService.reloadTimeline(for: dynamicWidgetId)
      }
    )
    try await dynamicWidgetUpdater.updateDynamicWidget(
      dynamicWidgetID: dynamicWidgetId,
      dynamicWidgetPropsJSON: dynamicWidgetPropsJson
    )
  }

  /// Stores the app's language override in the App Group, where the widget extension reads it as
  /// `env.appLocale` (ADR 0009 §3), then reloads every widget and re-renders running Dynamic Live
  /// Activities so it takes effect at once. Throws `WidgetError.appGroupNotConfigured` without a
  /// `groupIdentifier`, since the extension could never see the value.
  func setDynamicWidgetLocale(tag: String?) async throws {
    try VoltraWidgetDefaults.setDynamicWidgetLocale(tag)
    VoltraWidgetService.reloadAllTimelines()
    // Re-send each running Dynamic Live Activity its current content so WidgetKit renders it again
    // with the new env.appLocale (the render cache is keyed on the locale environment). This is the
    // release-safe half of `reloadDynamicLiveActivities`, which is DEBUG-only because it also
    // refetches bundles from Metro.
    await VoltraDynamicLiveActivityRegistry.shared.reload(definitionIds: nil)
  }

  /// Stores the choices of a widget's `dynamicOptions` Edit Widget parameter and reloads every widget
  /// that shows them, so a placement whose choice went away falls back to the first one at once.
  func setWidgetParameterOptions(widgetId: String, parameter: String, optionsJson: String) async throws {
    if let targetError = WidgetParameterOptionsTargetError.check(
      widgetId: widgetId,
      parameter: parameter,
      widgetIds: Bundle.main.object(forInfoDictionaryKey: VoltraStorageKeys.widgetIds) as? [String] ?? [],
      dynamicWidgetParameters: Bundle.main.object(forInfoDictionaryKey: VoltraStorageKeys.dynamicWidgetParameters)
        as? [String: [String]] ?? [:]
    ) {
      throw targetError
    }
    let options = try JSONDecoder().decode([WidgetParameterOption].self, from: Data(optionsJson.utf8))
    let location = WidgetParameterOptionsLocation.of(
      widgetId: widgetId,
      parameter: parameter,
      parameterEntities: Bundle.main.object(forInfoDictionaryKey: VoltraStorageKeys.dynamicWidgetParameterEntities)
        as? [String: [String: String]] ?? [:]
    )
    switch location {
    case let .widget(widgetId, parameter):
      try VoltraWidgetDefaults.setWidgetParameterOptions(options, widgetId: widgetId, parameter: parameter)
      VoltraWidgetService.reloadTimeline(for: widgetId)
    case let .entity(name, widgetIds):
      try VoltraWidgetDefaults.setEntityParameterOptions(options, entityName: name)
      widgetIds.forEach(VoltraWidgetService.reloadTimeline(for:))
    }
  }

  func updateWidget(widgetId: String, jsonString: String, options: UpdateWidgetOptions?) async throws {
    try VoltraWidgetService.setWidgetData(widgetId: widgetId, jsonString: jsonString, deepLinkUrl: options?.deepLinkUrl)

    // Clear any scheduled timeline so single-entry data takes effect
    VoltraWidgetService.removeTimeline(for: widgetId)

    // Reload the widget timeline
    VoltraWidgetService.reloadTimeline(for: widgetId)
  }

  func scheduleWidget(widgetId: String, timelineJson: String) async throws {
    try VoltraWidgetService.setTimeline(widgetId: widgetId, timelineJson: timelineJson)

    // Reload the widget timeline to pick up scheduled entries
    VoltraWidgetService.reloadTimeline(for: widgetId)
  }

  func reloadWidgets(widgetIds: [String]?) async {
    #if DEBUG
      // Refresh the relayed dev-server URL before reloading (hot-reload path) so the extension
      // fetches from the current Metro host.
      syncDevServerURL()
    #endif
    if let ids = widgetIds, !ids.isEmpty {
      for widgetId in ids {
        VoltraWidgetService.reloadTimeline(for: widgetId)
      }
    } else {
      VoltraWidgetService.reloadAllTimelines()
    }
  }

  func clearWidget(widgetId: String) async {
    VoltraWidgetService.removeAllData(for: widgetId)
    VoltraWidgetDefaults.removeParameterOptions(for: widgetId)
    VoltraWidgetService.clearWidgetServerState(for: widgetId)
    VoltraWidgetService.reloadTimeline(for: widgetId)
  }

  func clearAllWidgets() async {
    VoltraWidgetService.removeAllWidgets()
    VoltraWidgetDefaults.removeParameterOptions(for: nil)

    for widgetId in VoltraWidgetServer.serverDrivenWidgetIds {
      VoltraWidgetService.clearWidgetServerState(for: widgetId)
    }

    VoltraWidgetService.reloadAllTimelines()
  }

  func getActiveWidgets() async throws -> [[String: String]] {
    try await VoltraWidgetService.getActiveWidgets()
  }

  /// - Returns: an error message when the settings were rejected, or nil when they were applied.
  func setWidgetServerUpdate(settingsJson: String, widgetId: String?) -> String? {
    VoltraWidgetService.setWidgetServerUpdate(settingsJson: settingsJson, widgetId: widgetId)
  }

  func clearWidgetServerUpdate(widgetId: String?) -> String? {
    VoltraWidgetService.clearWidgetServerUpdate(widgetId: widgetId)
  }

  func getWidgetServerUpdate(widgetId: String?) -> String? {
    VoltraWidgetService.getWidgetServerUpdate(widgetId: widgetId)
  }

  func setWidgetServerCredentials(token: String, headers: [String: String]?) {
    VoltraWidgetService.setWidgetServerCredentials(token: token, headers: headers)
  }

  func clearWidgetServerCredentials() {
    VoltraWidgetService.clearWidgetServerCredentials()
  }

  // MARK: - Private Helpers

  private func mapError(_ error: Error) -> Error {
    if let moduleError = error as? VoltraErrors {
      return moduleError
    }

    if let serviceError = error as? VoltraLiveActivityError {
      switch serviceError {
      case .unsupportedOS:
        return VoltraErrors.unsupportedOS
      case .liveActivitiesNotEnabled:
        return VoltraErrors.liveActivitiesNotEnabled
      case .notFound:
        return VoltraErrors.notFound
      case .rendererMismatch:
        return VoltraErrors.rendererMismatch
      }
    }
    if let dynamicError = error as? VoltraDynamicLiveActivityError {
      switch dynamicError {
      case .rendererMismatch:
        return VoltraErrors.rendererMismatch
      case .unknownDefinition, .payloadTooLarge, .resourceUnavailable:
        return VoltraErrors.unexpectedError(error)
      }
    }
    return VoltraErrors.unexpectedError(error)
  }

  private func resolvePushType(channelId rawChannelId: String?) throws -> PushType? {
    guard let rawChannelId else {
      return pushNotificationsEnabled ? .token : nil
    }

    let channelId = rawChannelId.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !channelId.isEmpty else {
      throw VoltraErrors.unexpectedError(
        NSError(
          domain: "VoltraModule",
          code: -20,
          userInfo: [NSLocalizedDescriptionKey: "channelId must be a non-empty string."]
        )
      )
    }

    guard pushNotificationsEnabled else {
      throw VoltraErrors.unexpectedError(
        NSError(
          domain: "VoltraModule",
          code: -21,
          userInfo: [NSLocalizedDescriptionKey: "channelId requires enablePushNotifications: true in the Voltra plugin config."]
        )
      )
    }

    if #available(iOS 18.0, *) {
      return .channel(channelId)
    }

    // On iOS <18, broadcast channels are unavailable, so fall back to token-based updates.
    return .token
  }

  private func validatePayloadSize(_ compressedPayload: String, operation: String) throws {
    let dataSize = compressedPayload.utf8.count
    let safeBudget = VoltraConstants.compressedPayloadSafeBudget
    let hardCap = VoltraConstants.maxPayloadSizeBytes
    VoltraLogger.module.debug("Compressed payload: \(dataSize)B (budget \(safeBudget)B, hard cap \(hardCap)B)")

    if dataSize > safeBudget {
      throw VoltraErrors.unexpectedError(
        NSError(
          domain: "VoltraModule",
          code: operation == "start" ? -10 : -11,
          userInfo: [NSLocalizedDescriptionKey: "Compressed payload too large: \(dataSize)B (safe budget \(safeBudget)B, hard cap \(hardCap)B). Reduce the UI before \(operation == "start" ? "starting" : "updating") the Live Activity."]
        )
      )
    }
  }

  private func convertToActivityKitDismissalPolicy(_ options: DismissalPolicyOptions?) -> ActivityUIDismissalPolicy {
    guard let options = options else {
      return .immediate
    }

    switch options.type {
    case "immediate":
      return .immediate
    case "after":
      if let timestamp = options.date?.doubleValue {
        let date = Date(timeIntervalSince1970: timestamp / 1000.0)
        return .after(date)
      }
      return .immediate
    default:
      return .immediate
    }
  }
}
