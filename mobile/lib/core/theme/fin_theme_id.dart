/// The four official FINLEDIQ appearances (same ids and order as the Web: lib/theme/theme.ts).
enum FinThemeId {
  emerald('emerald'),
  champagne('champagne'),
  emeraldChampagne('emerald-champagne'),
  notebook('notebook');

  const FinThemeId(this.id);

  /// The stored / message-key id (`theme.<id>`).
  final String id;

  static const FinThemeId defaultTheme = FinThemeId.emerald;

  static FinThemeId? tryParse(String? value) {
    for (final FinThemeId theme in values) {
      if (theme.id == value) return theme;
    }
    return null;
  }
}
