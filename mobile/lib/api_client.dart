import 'dart:io';

import 'package:cookie_jar/cookie_jar.dart';
import 'package:dio/dio.dart';
import 'package:dio_cookie_manager/dio_cookie_manager.dart';
import 'package:path_provider/path_provider.dart';

class ApiClient {
  ApiClient(this.dio);
  final Dio dio;
  static const baseUrl = String.fromEnvironment(
    'TALABE_API_URL',
    defaultValue: 'https://talabe.vercel.app/api',
  );
  static Future<ApiClient> create() async {
    final dir = await getApplicationDocumentsDirectory();
    final path = Directory(dir.path + '/talabe_cookies');
    await path.create(recursive: true);
    final jar = PersistCookieJar(storage: FileStorage(path.path));
    final client = Dio(
      BaseOptions(
        baseUrl: baseUrl,
        connectTimeout: const Duration(seconds: 20),
        receiveTimeout: const Duration(seconds: 25),
        headers: const {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        validateStatus: (s) => s != null && s < 500,
      ),
    );
    client.interceptors.add(CookieManager(jar));
    return ApiClient(client);
  }

  Future<Map<String, dynamic>> get(String p) => _send(() => dio.get(p));
  Future<Map<String, dynamic>> post(String p, {Object? data}) =>
      _send(() => dio.post(p, data: data));
  Future<Map<String, dynamic>> put(String p, {Object? data}) =>
      _send(() => dio.put(p, data: data));
  Future<Map<String, dynamic>> patch(String p, {Object? data}) =>
      _send(() => dio.patch(p, data: data));
  Future<Map<String, dynamic>> _send(
    Future<Response<dynamic>> Function() run,
  ) async {
    try {
      final r = await run();
      final b = r.data;
      if (r.statusCode == 403 &&
          r.headers.value('x-vercel-mitigated') == 'challenge')
        throw ApiFailure('حماية الخادم أوقفت الطلب مؤقتاً. حاول لاحقاً.');
      if ((r.statusCode ?? 500) >= 400)
        throw ApiFailure(
          b is Map
              ? (b['error']?.toString() ??
                  'خطأ HTTP ' + r.statusCode.toString())
              : 'الخادم رفض الطلب (HTTP ' + r.statusCode.toString() + ').',
        );
      if (b is Map<String, dynamic>) return b;
      if (b is Map) return Map<String, dynamic>.from(b);
      throw ApiFailure('استجابة غير مفهومة من الخادم.');
    } on DioException catch (e) {
      final b = e.response?.data;
      throw ApiFailure(
        b is Map
            ? (b['error']?.toString() ?? 'تعذر الاتصال بالخادم.')
            : (e.response == null
                ? 'تعذر الاتصال بالخادم. تحقق من الإنترنت.'
                : 'خطأ HTTP ' + e.response!.statusCode.toString()),
      );
    }
  }

  Future<void> logout() async {
    try {
      await dio.post('/auth/logout');
    } catch (_) {}
    final d = await getApplicationDocumentsDirectory();
    await PersistCookieJar(storage: FileStorage(d.path + '/talabe_cookies'))
        .deleteAll();
  }
}

class ApiFailure implements Exception {
  ApiFailure(this.message);
  final String message;
  @override
  String toString() => message;
}
