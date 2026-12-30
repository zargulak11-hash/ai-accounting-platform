import 'package:finlediq_mobile/app/not_found_page.dart';
import 'package:finlediq_mobile/core/config/app_config.dart';
import 'package:finlediq_mobile/main.dart';
import 'package:flutter_test/flutter_test.dart';

/// An unusable FINLEDIQ_API_BASE_URL is reported as such at start-up, never as "page not found".
void main() {
  testWidgets('invalid API address → a clear configuration error, not the not-found page', (WidgetTester tester) async {
    late final String message;
    try {
      AppConfig.resolveApiBaseUrl('http://api.example.tj/api/v1');
    } on ArgumentError catch (error) {
      message = '${error.message}';
    }
    await tester.pumpWidget(ConfigErrorApp(message: message));
    expect(find.text('FINLEDIQ cannot start: invalid API address'), findsOneWidget);
    expect(find.textContaining('FINLEDIQ_API_BASE_URL'), findsOneWidget);
    expect(find.byType(NotFoundPage), findsNothing);
  });
}
