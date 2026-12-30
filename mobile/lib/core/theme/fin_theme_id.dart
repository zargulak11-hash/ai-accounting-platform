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

  /// The theme switch is hidden (same as the Web THEME_SWITCHER_ENABLED): the app always shows [defaultTheme]
  /// (dark violet / white), whatever was saved before. The other token sets and the selector stay in the code;
  /// set this to true to offer them again.
  static const bool switcherEnabled = false;

  static FinThemeId? tryParse(String? value) {
    for (final FinThemeId theme in values) {
      if (theme.id == value) return theme;
    }
    return null;
  }
}
