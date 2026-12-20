import 'api_error.dart';
import 'json.dart';

/// Parses a response body; a body that does not match the contract becomes CLIENT_UNEXPECTED_RESPONSE.
T parseBody<T>(Object? body, T Function(Json json) parse) {
  try {
    return parse(asJson(body));
  } on FormatException {
    throw const ApiError(
      status: null,
      code: ClientErrorCodes.unexpected,
      message: 'The server returned an unexpected response.',
    );
  } on TypeError {
    throw const ApiError(
      status: null,
      code: ClientErrorCodes.unexpected,
      message: 'The server returned an unexpected response.',
    );
  }
}
