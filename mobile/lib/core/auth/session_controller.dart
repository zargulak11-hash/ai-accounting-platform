import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/data/auth_repository.dart';
import '../../features/auth/domain/user.dart';
import '../api/api_client.dart';
import '../api/api_error.dart';
import '../app/providers.dart';
import '../localization/language_controller.dart';
import 'token_store.dart';

enum SessionStatus {
  /// Reading the persisted session at app start.
  restoring,
  signedOut,
  signedIn,
}

class SessionState {
  const SessionState({required this.status, required this.epoch, this.lastEndReason, this.endedNotice = 0});

  final SessionStatus status;

  /// Increments whenever a session starts or ends. Every data provider watches it, so no data of a previous
  /// user stays in memory (Web: `queryClient.clear()`).
  final int epoch;

  /// Why the last session ended (null while signed in or before any session). A deliberate sign-out does not
  /// remember a "return to" page, so the next person on a shared device starts fresh.
  final SessionEndReason? lastEndReason;

  /// Increments when a session ended for a reason other than sign-out (UI shows "session.ended").
  final int endedNotice;

  SessionState copyWith({SessionStatus? status, int? epoch, SessionEndReason? lastEndReason, int? endedNotice}) =>
      SessionState(
        status: status ?? this.status,
        epoch: epoch ?? this.epoch,
        lastEndReason: lastEndReason ?? this.lastEndReason,
        endedNotice: endedNotice ?? this.endedNotice,
      );
}

/// Owns the session lifecycle: restore at start, start after sign-in / sign-up, sign out, and reactions to the
/// API client's session signals.
class SessionController extends Notifier<SessionState> {
  late TokenStore _tokens;
  late ApiClient _api;

  @override
  SessionState build() {
    _tokens = ref.watch(tokenStoreProvider);
    _api = ref.watch(apiClientProvider);

    void onTokens() {
      final bool signedIn = _tokens.hasSession;
      final SessionState current = state;
      if (signedIn && current.status != SessionStatus.signedIn) {
        state = SessionState(
          status: SessionStatus.signedIn,
          epoch: current.epoch + 1,
          endedNotice: current.endedNotice,
        );
      } else if (!signedIn && current.status == SessionStatus.signedIn) {
        state = current.copyWith(status: SessionStatus.signedOut, epoch: current.epoch + 1);
      }
    }

    _tokens.addListener(onTokens);
    final StreamSubscription<SessionEndReason> ended = _api.sessionEnded.listen((SessionEndReason reason) {
      state = SessionState(
        status: SessionStatus.signedOut,
        epoch: state.epoch + (state.status == SessionStatus.signedIn ? 1 : 0),
        lastEndReason: reason,
        endedNotice: reason == SessionEndReason.signedOut ? state.endedNotice : state.endedNotice + 1,
      );
    });
    ref.onDispose(() {
      _tokens.removeListener(onTokens);
      ended.cancel();
    });

    Future<void>.microtask(_restore);
    return const SessionState(status: SessionStatus.restoring, epoch: 0);
  }

  Future<void> _restore() async {
    final Tokens? tokens = await _tokens.restore();
    if (tokens == null && state.status == SessionStatus.restoring) {
      state = state.copyWith(status: SessionStatus.signedOut);
    }
  }

  /// After sign-in / sign-up: switch the interface to the account's language, then store the tokens.
  Future<void> start(AuthResult result) async {
    ref.read(languageProvider.notifier).setLanguage(result.user.preferredLanguage);
    await _api.startSession(result.tokens);
  }

  /// Ends the server session (best effort), then always the local one.
  Future<void> signOut() async {
    final Tokens? tokens = _tokens.current;
    if (tokens != null) {
      await ref
          .read(authRepositoryProvider)
          .logoutOnServer(tokens.refreshToken, ref.read(configProvider).logoutTimeout);
    }
    await _api.endSession(SessionEndReason.signedOut);
  }
}

final NotifierProvider<SessionController, SessionState> sessionProvider =
    NotifierProvider<SessionController, SessionState>(SessionController.new);

/// Watch this in every data provider (see [SessionState.epoch]).
final Provider<int> sessionEpochProvider = Provider<int>(
  (Ref ref) => ref.watch(sessionProvider.select((s) => s.epoch)),
);

/// `GET /me` — the current user and all memberships. Reloaded on every session change and after a
/// PASSWORD_CHANGE_REQUIRED signal.
final FutureProvider<Me> meProvider = FutureProvider<Me>((Ref ref) async {
  ref.watch(sessionEpochProvider);
  if (ref.watch(sessionProvider.select((SessionState s) => s.status)) != SessionStatus.signedIn) {
    throw const ApiError(status: 401, code: 'NOT_AUTHENTICATED', message: 'Please sign in to continue.');
  }
  final StreamSubscription<void> sub = ref
      .watch(apiClientProvider)
      .passwordChangeRequired
      .listen((_) => ref.invalidateSelf());
  ref.onDispose(sub.cancel);
  return ref.watch(authRepositoryProvider).getMe();
});
