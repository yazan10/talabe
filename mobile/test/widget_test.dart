import 'package:flutter_test/flutter_test.dart';
import 'package:talabe/api_client.dart';

void main() {
  test('API failures expose a readable message', () {
    expect(ApiFailure('تعذر الاتصال').toString(), 'تعذر الاتصال');
  });
}
