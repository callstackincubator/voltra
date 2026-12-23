/**
 * Android resource names (XML filenames, string names, etc.) must contain only lowercase a-z,
 * 0-9, or underscore. Widget ids may be PascalCase, so derive a valid resource-name segment.
 * Mirrors the Expo plugin's `androidWidgetResourceId`; keep the two in step so both setups produce
 * the same resources. Keep the raw id for class names such as the widget receiver.
 */
export function androidResourceSegment(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_]/g, '_')
}
