/// The five official FINLEDIQ appearances (same ids and order as the Web: lib/theme/theme.ts). Violet is the
/// default; Emerald Green and the other three are alternatives.
enum FinThemeId {
  violet('violet'),
  emerald('emerald'),
  champagne('champagne'),
  emeraldChampagne('emerald-champagne'),
  notebook('notebook');

  const FinThemeId(this.id);

  /// The stored / message-key id (`theme.<id>`).
  final String id;

  static const FinThemeId defaultTheme = FinThemeId.violet;

  /// The theme switch (same as the Web THEME_SWITCHER_ENABLED): true offers all five appearances (Violet + White
  /// default) and keeps the choice on this device; false would pin the app to [defaultTheme] and hide the picker.
  static const bool switcherEnabled = true;

  static FinThemeId? tryParse(String? value) {
    for (final FinThemeId theme in values) {
      if (theme.id == value) return theme;
    }
    return null;
  }
}
