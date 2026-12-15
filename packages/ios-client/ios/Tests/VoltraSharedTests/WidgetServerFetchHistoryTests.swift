@testable import VoltraSharedCore
import XCTest

final class WidgetServerFetchHistoryTests: XCTestCase {
  func testClearingAWidgetRemovesItsInstanceHistoryWithoutErasingOtherWidgets() throws {
    let suite = "VoltraWidgetServerFetchHistoryTests.\(UUID().uuidString)"
    let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
    defer { defaults.removePersistentDomain(forName: suite) }

    let statuses = DynamicWidgetServerPropsStore(defaults: defaults)
    let widget = WidgetScope.of("weather")
    let fetched = WidgetScope.of("weather", configuration: ["city": "Hanoi"])
    let failed = WidgetScope.of("weather", configuration: ["city": "Danang"])
    let other = WidgetScope.of("weather_hourly", configuration: ["city": "Hanoi"])

    // Stored history can outlive the props and their instance index.
    for scope in [widget, fetched, other] {
      statuses.recordSuccess(fetchedAt: 100, httpStatus: 200, for: scope)
      statuses.noteAppWrite(for: scope)
      defaults.set("\"cached\"", forKey: "Voltra_WidgetServerEtag_\(scope.storageKey)")
      defaults.set("https://example.test/widget", forKey: "Voltra_WidgetServerEtagUrl_\(scope.storageKey)")
    }
    statuses.recordFailure(DynamicWidgetServerStatus.errorNetwork, for: failed)

    statuses.clear(widgetId: "weather")
    WidgetServerEtagStore.clear(widgetId: "weather", defaults: defaults)

    for scope in [widget, fetched, failed] {
      XCTAssertEqual(statuses.status(for: scope), .neverFetched)
      XCTAssertNil(statuses.appWriteAt(for: scope))
      XCTAssertNil(defaults.object(forKey: "Voltra_WidgetServerEtag_\(scope.storageKey)"))
      XCTAssertNil(defaults.object(forKey: "Voltra_WidgetServerEtagUrl_\(scope.storageKey)"))
    }

    XCTAssertEqual(statuses.status(for: other).status, DynamicWidgetServerStatus.fresh)
    XCTAssertNotNil(statuses.appWriteAt(for: other))
    XCTAssertEqual(defaults.string(forKey: "Voltra_WidgetServerEtag_\(other.storageKey)"), "\"cached\"")
    XCTAssertEqual(defaults.string(forKey: "Voltra_WidgetServerEtagUrl_\(other.storageKey)"), "https://example.test/widget")
  }
}
