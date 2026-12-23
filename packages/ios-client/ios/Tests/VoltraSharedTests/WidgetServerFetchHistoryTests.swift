@testable import VoltraSharedCore
import XCTest

final class WidgetServerFetchHistoryTests: XCTestCase {
  func testClearingAWidgetRemovesItsInstanceHistoryWithoutErasingOtherWidgets() throws {
    let suite = "VoltraWidgetServerFetchHistoryTests.\(UUID().uuidString)"
    let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
    defer { defaults.removePersistentDomain(forName: suite) }

    let statuses = DynamicWidgetServerPropsStore(defaults: defaults)
    let widget = WidgetScope.of("weather")
    let instanceKey = try XCTUnwrap(WidgetCanonicalConfiguration.key(["city": "Hanoi"]))
    let instance = WidgetScope.instance(id: "weather", key: instanceKey)
    let other = WidgetScope.of("weather_hourly", configuration: ["city": "Hanoi"])

    for scope in [widget, instance, other] {
      statuses.recordSuccess(fetchedAt: 100, httpStatus: 200, for: scope)
      defaults.set("\"cached\"", forKey: "Voltra_WidgetServerEtag_\(scope.storageKey)")
      defaults.set("https://example.test/widget", forKey: "Voltra_WidgetServerEtagUrl_\(scope.storageKey)")
    }

    statuses.clear(widgetId: "weather", instanceKeys: [instanceKey])
    WidgetServerEtagStore.clear(widgetId: "weather", instanceKeys: [instanceKey], defaults: defaults)

    for scope in [widget, instance] {
      XCTAssertEqual(statuses.status(for: scope), .neverFetched)
      XCTAssertNil(defaults.object(forKey: "Voltra_WidgetServerEtag_\(scope.storageKey)"))
      XCTAssertNil(defaults.object(forKey: "Voltra_WidgetServerEtagUrl_\(scope.storageKey)"))
    }

    XCTAssertEqual(statuses.status(for: other).status, DynamicWidgetServerStatus.fresh)
    XCTAssertEqual(defaults.string(forKey: "Voltra_WidgetServerEtag_\(other.storageKey)"), "\"cached\"")
    XCTAssertEqual(defaults.string(forKey: "Voltra_WidgetServerEtagUrl_\(other.storageKey)"), "https://example.test/widget")
  }
}
