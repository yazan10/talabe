// ignore_for_file: deprecated_member_use

import 'package:flutter/material.dart';

import 'live_tracking_page.dart';

import 'api_client.dart';

const _orange = Color(0xFFF97316);
const _ink = Color(0xFF172033);

class TalabeFeaturePage extends StatefulWidget {
  const TalabeFeaturePage({
    super.key,
    required this.page,
    required this.api,
    required this.user,
  });
  final String page;
  final ApiClient api;
  final Map<String, dynamic> user;
  @override
  State<TalabeFeaturePage> createState() => _TalabeFeaturePageState();
}

class _TalabeFeaturePageState extends State<TalabeFeaturePage> {
  bool loading = true, busy = false;
  String? error;
  Map<String, dynamic> data = {};
  List<Map<String, dynamic>> rows = [];
  final Map<String, dynamic> prefs = {};
  @override
  void initState() {
    super.initState();
    load();
  }

  String get page => widget.page;
  Future<void> load() async {
    setState(() {
      loading = true;
      error = null;
    });
    try {
      String? path;
      String key = '';
      switch (page) {
        case 'destination':
          path = '/drivers/available';
          key = 'drivers';
          break;
        case 'open_orders':
          path = '/orders/open';
          key = 'orders';
          break;
        case 'addresses':
          path = '/addresses';
          key = 'addresses';
          break;
        case 'notifications':
          path = '/notifications';
          key = 'notifications';
          break;
        case 'wallet':
          path = '/wallet';
          break;
        case 'payments':
          path = '/payment-methods';
          key = 'methods';
          break;
        case 'employees':
          path = '/employees';
          key = 'employees';
          break;
        case 'company':
          path = '/company';
          break;
        case 'following':
          path = '/follows';
          key = 'profiles';
          break;
        case 'settings':
        case 'privacy':
          path = '/notifications/preferences';
          key = 'preferences';
          break;
        case 'orders':
          path = '/orders';
          key = 'orders';
          break;
      }
      if (path != null) {
        final r = await widget.api.get(path);
        if (key.isNotEmpty && r[key] is List)
          rows = (r[key] as List)
              .map((e) => Map<String, dynamic>.from(e as Map))
              .toList();
        data = Map<String, dynamic>.from(r);
        if (page == 'settings' || page == 'privacy')
          prefs.addAll(
            Map<String, dynamic>.from(r['preferences'] as Map? ?? {}),
          );
      }
    } catch (e) {
      error = e.toString();
    }
    if (mounted) setState(() => loading = false);
  }

  Future<void> act(Future<void> Function() fn) async {
    setState(() => busy = true);
    try {
      await fn();
      await load();
    } catch (e) {
      if (mounted) setState(() => error = e.toString());
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<String?> ask(
    String title,
    String label, {
    bool obscure = false,
  }) async {
    final c = TextEditingController();
    final v = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: TextField(
          controller: c,
          obscureText: obscure,
          decoration: InputDecoration(labelText: label),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, c.text.trim()),
            child: const Text('حفظ'),
          ),
        ],
      ),
    );
    c.dispose();
    return v;
  }

  Future<void> newAddress() async {
    final label = await ask('إضافة عنوان', 'اسم العنوان (المنزل / العمل)');
    if (label == null || label.isEmpty) return;
    final details = await ask('تفاصيل العنوان', 'المدينة، الشارع، رقم المبنى');
    if (details == null || details.isEmpty) return;
    await act(
      () => widget.api.post(
        '/addresses',
        data: {
          'label': label,
          'details': details,
          'type': 'other',
          'isDefault': rows.isEmpty,
        },
      ),
    );
  }

  Future<void> newOrder({String? driverId}) async {
    final address = await ask('طلب توصيل', 'عنوان الاستلام أو التوصيل');
    if (address == null || address.isEmpty) return;
    final items = <Map<String, dynamic>>[];
    while (items.length < 30) {
      final name = await ask('إضافة صنف ${items.length + 1}', 'اسم المنتج / الصنف (اتركه فارغاً للمتابعة)');
      if (name == null || name.isEmpty) break;
      final priceText = await ask('سعر الصنف', 'السعر التقديري بالشيكل');
      if (priceText == null) break;
      final price = double.tryParse(priceText.replaceAll(',', '.'));
      if (price == null || price < 0) {
        if (mounted) setState(() => error = 'السعر غير صحيح');
        return;
      }
      final quantityText = await ask('الكمية', 'أدخل عدد القطع');
      final quantity = int.tryParse(quantityText ?? '');
      if (quantity == null || quantity < 1 || quantity > 999) {
        if (mounted) setState(() => error = 'الكمية غير صحيحة');
        return;
      }
      items.add({'name': name, 'price': price, 'quantity': quantity});
    }
    final notes = await ask('ملاحظات إضافية', 'تفاصيل الطلب (اختياري)');
    await act(
      () => widget.api.post(
        '/orders',
        data: {
          'address': address,
          'items': items,
          'governorateId': widget.user['governorateId'],
          'driverId': driverId,
          'notes': notes,
        },
      ),
    );
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('تم إرسال الطلب مع ${items.length} صنف')),
    );
  }

  Future<void> addEmployee() async {
    final name = await ask('إضافة موظف', 'اسم الموظف');
    if (name == null || name.isEmpty) return;
    final phone = await ask('رقم الهاتف', 'رقم الجوال');
    if (phone == null || phone.isEmpty) return;
    final pass = await ask(
      'كلمة مرور مؤقتة',
      '8 أحرف على الأقل',
      obscure: true,
    );
    if (pass == null || pass.length < 8) return;
    await act(
      () => widget.api.post(
        '/employees',
        data: {
          'name': name,
          'phone': phone,
          'password': pass,
          'role': 'employee',
        },
      ),
    );
  }

  void explainPayments() => _info(
        'الدفع الإلكتروني',
        'الدفع بالبطاقة غير مفعّل حالياً. لن نطلب منك رقم البطاقة أو رمز CVV داخل التطبيق. سيظهر الدفع الإلكتروني بعد ربط بوابة دفع مرخّصة وتفعيل حساب التاجر.',
      );

  Future<void> savePrefs(String key, dynamic value) async {
    final apiKey = {
          'profile_visible': 'profileVisible',
          'show_phone': 'showPhone',
          'show_activity': 'showActivity',
          'login_alerts': 'loginAlerts',
          'notify_orders': 'orders',
          'notify_promotions': 'promotions',
          'notify_messages': 'messages',
          'push_enabled': 'push',
        }[key] ??
        key;
    await act(
      () =>
          widget.api.patch('/notifications/preferences', data: {apiKey: value}),
    );
  }

  @override
  Widget build(BuildContext context) {
    final title = {
          'destination': 'وجهتي',
          'open_orders': 'الطلبات المتاحة للسائقين',
          'orders': 'طلباتي',
          'new_order': 'طلب جديد',
          'profile': 'حسابي',
          'wallet': 'المحفظة',
          'employees': 'الموظفون',
          'addresses': 'عناويني',
          'payments': 'وسائل الدفع',
          'notifications': 'الإشعارات',
          'privacy': 'الخصوصية والأمان',
          'settings': 'الإعدادات',
          'rate': 'تقييم السائق',
          'following': 'المتابعة',
          'company': 'لوحة الشركة',
          'driver': 'لوحة السائق',
          'user': 'لوحة المستخدم',
          'landing': 'طلبي – خدمات التوصيل',
        }[page] ??
        'طلبي';
    return Scaffold(
      appBar: AppBar(
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w900)),
        actions: [IconButton(onPressed: load, icon: const Icon(Icons.refresh))],
      ),
      body: RefreshIndicator(
        onRefresh: load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (error != null) _error(error!),
            if (loading) const LinearProgressIndicator(),
            if (busy) const LinearProgressIndicator(),
            _content(),
          ],
        ),
      ),
      floatingActionButton: _fab(),
    );
  }

  Widget? _fab() {
    if (page == 'addresses')
      return FloatingActionButton.extended(
        onPressed: newAddress,
        icon: const Icon(Icons.add_location_alt),
        label: const Text('إضافة عنوان'),
      );
    if (page == 'employees' && widget.user['role'] == 'company')
      return FloatingActionButton.extended(
        onPressed: addEmployee,
        icon: const Icon(Icons.person_add),
        label: const Text('إضافة موظف'),
      );
    if (page == 'new_order')
      return FloatingActionButton.extended(
        onPressed: newOrder,
        icon: const Icon(Icons.add),
        label: const Text('إرسال الطلب'),
      );
    return null;
  }

  Widget _content() {
    switch (page) {
      case 'landing':
        return _landing();
      case 'user':
        return _dashboard(
          'لوحة المستخدم',
          'تابع طلباتك وأنشئ طلب توصيل جديد.',
          [
            ('طلباتي', 'orders'),
            ('وجهتي', 'destination'),
            ('عناويني', 'addresses'),
            ('المحفظة', 'wallet'),
          ],
        );
      case 'driver':
        return _dashboard(
          'لوحة السائق',
          'إدارة استقبال الطلبات ومتابعة عمليات التوصيل.',
          [('الطلبات المفتوحة', 'open_orders'), ('طلباتي', 'orders'), ('المحفظة', 'wallet'), ('التقييمات', 'rate')],
        );
      case 'company':
        return _company();
      case 'orders':
        return _orders();
      case 'new_order':
        return _newOrderIntro();
      case 'destination':
        return _drivers();
      case 'open_orders':
        return _openOrders();
      case 'wallet':
        return _wallet();
      case 'addresses':
        return _addresses();
      case 'notifications':
        return _notifications();
      case 'payments':
        return _payments();
      case 'employees':
        return _employees();
      case 'settings':
        return _settings(false);
      case 'privacy':
        return _settings(true);
      case 'following':
        return _following();
      case 'profile':
        return _profile();
      case 'rate':
        return _rate();
      default:
        return _landing();
    }
  }

  Widget _landing() => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _hero('طلبي', 'خدمات التوصيل التي تحتاجها، في تطبيق واحد.'),
          _tile(
            'إنشاء طلب توصيل',
            'أرسل طلبك وتابع حالته',
            Icons.add_box,
            () => newOrder(),
          ),
          _tile(
            'وجهتي',
            'اعثر على السائقين المتاحين',
            Icons.map,
            () => Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => TalabeFeaturePage(
                  page: 'destination',
                  api: widget.api,
                  user: widget.user,
                ),
              ),
            ),
          ),
          _tile(
            'الدعم والمساعدة',
            'تواصل مع فريق طلبي',
            Icons.support_agent,
            () => _info(
              'مركز الدعم',
              'سيتم ربط قنوات الدعم الرسمية بعد اعتماد بيانات التواصل.',
            ),
          ),
        ],
      );
  Widget _dashboard(String title, String desc, List<(String, String)> links) =>
      Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _hero(title, desc),
          if (page == 'user')
            _tile('طلب جديد', 'إنشاء طلب توصيل', Icons.add, () => newOrder()),
          ...links.map(
            (e) => _tile(
              e.$1,
              'فتح القسم',
              Icons.chevron_left,
              () => Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => TalabeFeaturePage(
                    page: e.$2,
                    api: widget.api,
                    user: widget.user,
                  ),
                ),
              ),
            ),
          ),
        ],
      );
  Widget _company() {
    final c = Map<String, dynamic>.from(data['company'] as Map? ?? {});
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _hero(
          c['name']?.toString() ?? 'لوحة الشركة',
          'إدارة نشاطك والموظفين والطلبات.',
        ),
        _stat('طلبات اليوم', data['ordersToday'] ?? 0),
        _stat('الموظفون', data['employeeCount'] ?? 0),
        _stat('إيرادات اليوم', data['revenueToday'] ?? 0),
        _tile(
          'إدارة الموظفين',
          'إضافة ومتابعة الموظفين',
          Icons.groups,
          () => Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => TalabeFeaturePage(
                page: 'employees',
                api: widget.api,
                user: widget.user,
              ),
            ),
          ),
        ),
        _tile(
          'الطلبات',
          'عرض طلبات الشركة',
          Icons.receipt_long,
          () => Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => TalabeFeaturePage(
                page: 'orders',
                api: widget.api,
                user: widget.user,
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _orders() {
    if (rows.isEmpty) return _empty('لا توجد طلبات حالياً');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: rows.map((o) {
        final status = o['status']?.toString() ?? 'pending';
        final id = o['id']?.toString() ?? '';
        return Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'طلب #${id.length > 8 ? id.substring(0, 8) : id}',
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
                Text(o['address']?.toString() ?? 'عنوان غير محدد'),
                const SizedBox(height: 6),
                _status(status),
                Text('${o['total_amount'] ?? 0} ${o['currency'] ?? 'ILS'}'),
                if (['accepted', 'picked_up', 'on_the_way'].contains(status))
                  OutlinedButton.icon(
                    onPressed: () => Navigator.push(context, MaterialPageRoute(
                      builder: (_) => LiveTrackingPage(api: widget.api, orderId: id),
                    )),
                    icon: const Icon(Icons.map_outlined),
                    label: const Text('تتبع السائق مباشرة'),
                  ),
                if (widget.user['role'] == 'user' &&
                    [
                      'pending',
                      'accepted',
                      'picked_up',
                      'on_the_way',
                    ].contains(status))
                  TextButton(
                    onPressed: () => act(
                      () => widget.api.patch(
                        '/orders/$id/status',
                        data: {'status': 'cancelled'},
                      ),
                    ),
                    child: const Text('إلغاء الطلب'),
                  ),
              ],
            ),
          ),
        );
      }).toList(),
    );
  }

  Widget _newOrderIntro() => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _hero('طلب توصيل جديد', 'حدد عنوانك وأرسل طلبك إلى شبكة السائقين.'),
          _tile(
            'اختيار سائق متاح',
            'تصفح السائقين حسب المحافظة',
            Icons.delivery_dining,
            () => Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => TalabeFeaturePage(
                  page: 'destination',
                  api: widget.api,
                  user: widget.user,
                ),
              ),
            ),
          ),
          FilledButton.icon(
            onPressed: newOrder,
            icon: const Icon(Icons.send),
            label: const Text('إنشاء طلب بدون اختيار سائق'),
          ),
        ],
      );
  Widget _openOrders() {
    if (widget.user['role'] != 'driver') return _empty('هذه الصفحة مخصصة للسائقين.');
    if (rows.isEmpty) return _empty('لا توجد طلبات مفتوحة في منطقتك حالياً.');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: rows.map((o) {
        final id = o['id']?.toString() ?? '';
        final items = (o['items'] as List? ?? []);
        return Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text('طلب متاح #${id.length > 8 ? id.substring(0, 8) : id}', style: const TextStyle(fontWeight: FontWeight.bold)),
              Text(o['address']?.toString() ?? 'العنوان غير محدد'),
              if (o['customer_name'] != null) Text('العميل: ${o['customer_name']}'),
              Text('المجموع: ${o['total_amount'] ?? 0} ILS'),
              if (items.isNotEmpty) Text('عدد الأصناف: ${items.length}'),
              const SizedBox(height: 8),
              FilledButton.icon(
                onPressed: busy ? null : () => act(() => widget.api.post('/orders/$id/claim')),
                icon: const Icon(Icons.check_circle_outline),
                label: const Text('قبول واستلام الطلب'),
              ),
            ]),
          ),
        );
      }).toList(),
    );
  }

  Widget _drivers() {
    if (rows.isEmpty) return _empty('لا يوجد سائقون متاحون حالياً في منطقتك.');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: rows
          .map(
            (d) => Card(
              child: ListTile(
                leading: const CircleAvatar(child: Icon(Icons.delivery_dining)),
                title: Text(d['name']?.toString() ?? 'سائق'),
                subtitle: Text(
                  '${d['vehicleType'] ?? 'مركبة'} • ⭐ ${d['rating'] ?? '—'}',
                ),
                trailing: FilledButton(
                  onPressed: () => newOrder(driverId: d['id']?.toString()),
                  child: const Text('اطلب'),
                ),
              ),
            ),
          )
          .toList(),
    );
  }

  Widget _wallet() {
    final a = Map<String, dynamic>.from(data['account'] as Map? ?? {});
    final tx = (data['transactions'] as List? ?? []);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _hero('رصيدك', '${a['balance'] ?? 0} ${a['currency'] ?? 'ILS'}'),
        const Text(
          'آخر الحركات',
          style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18),
        ),
        if (tx.isEmpty) _empty('لا توجد حركات مالية مسجلة.'),
        ...tx.map(
          (t) => _tile(
            t['description']?.toString() ??
                t['type']?.toString() ??
                'حركة محفظة',
            '${t['amount'] ?? 0} ${a['currency'] ?? 'ILS'}',
            Icons.receipt_long,
            () => {},
          ),
        ),
      ],
    );
  }

  Widget _addresses() => rows.isEmpty
      ? _empty('لم تحفظ أي عناوين بعد. استخدم زر إضافة عنوان.')
      : Column(
          children: rows
              .map(
                (a) => Card(
                  child: ListTile(
                    leading: const Icon(Icons.location_on, color: _orange),
                    title: Text(a['label']?.toString() ?? 'عنوان'),
                    subtitle: Text(a['details']?.toString() ?? ''),
                    trailing: PopupMenuButton<String>(
                      onSelected: (v) {
                        if (v == 'delete')
                          act(
                            () =>
                                widget.api.dio.delete('/addresses/${a['id']}'),
                          );
                        if (v == 'default')
                          act(
                            () => widget.api.patch(
                              '/addresses/${a['id']}',
                              data: {'isDefault': true},
                            ),
                          );
                      },
                      itemBuilder: (_) => const [
                        PopupMenuItem(
                          value: 'default',
                          child: Text('تعيين افتراضي'),
                        ),
                        PopupMenuItem(value: 'delete', child: Text('حذف')),
                      ],
                    ),
                  ),
                ),
              )
              .toList(),
        );
  Widget _notifications() => rows.isEmpty
      ? _empty('لا توجد إشعارات حالياً.')
      : Column(
          children: rows
              .map(
                (n) => Card(
                  child: ListTile(
                    leading: Icon(
                      n['read_at'] == null
                          ? Icons.notifications_active
                          : Icons.notifications_none,
                      color: _orange,
                    ),
                    title: Text(n['title']?.toString() ?? 'إشعار'),
                    subtitle: Text(n['body']?.toString() ?? ''),
                    onTap: () => act(
                      () => widget.api.patch(
                        '/notifications/read',
                        data: {'id': n['id']},
                      ),
                    ),
                  ),
                ),
              )
              .toList(),
        );
  Widget _payments() => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _hero('طرق الدفع', 'الدفع عند الاستلام متاح حسب الخدمة والمنطقة.'),
          Card(
            child: ListTile(
              leading: const Icon(Icons.payments_outlined, color: _orange),
              title: const Text('الدفع عند الاستلام'),
              subtitle: const Text('تسديد قيمة الطلب نقداً عند استلامه من السائق.'),
            ),
          ),
          Card(
            child: ListTile(
              leading: const Icon(Icons.lock_outline, color: _orange),
              title: const Text('الدفع الإلكتروني'),
              subtitle: const Text('قيد التجهيز بعد اعتماد بوابة الدفع وتفعيل حساب التاجر.'),
              trailing: const Icon(Icons.info_outline),
              onTap: explainPayments,
            ),
          ),
          if (rows.isNotEmpty) ...[
            const SizedBox(height: 12),
            const Text('وسائل محفوظة سابقاً'),
            ...rows.map((m) => ListTile(
              leading: const Icon(Icons.credit_card),
              title: Text(m['label']?.toString() ?? 'وسيلة دفع'),
            )),
          ],
        ],
      );
  Widget _employees() => rows.isEmpty
      ? _empty('لا يوجد موظفون مرتبطون بالشركة.')
      : Column(
          children: rows
              .map(
                (e) => Card(
                  child: ListTile(
                    leading: const CircleAvatar(child: Icon(Icons.person)),
                    title: Text(e['name']?.toString() ?? 'موظف'),
                    subtitle: Text('${e['phone'] ?? ''} • ${e['role'] ?? ''}'),
                    trailing: widget.user['role'] == 'company'
                        ? PopupMenuButton<String>(
                            onSelected: (v) {
                              if (v == 'disable' || v == 'enable') {
                                act(() => widget.api.patch('/employees/${e['id']}', data: {'active': v == 'enable'}));
                              }
                              if (v == 'remove') {
                                act(() => widget.api.dio.delete('/employees/${e['id']}'));
                              }
                            },
                            itemBuilder: (_) => [
                              PopupMenuItem(value: e['is_active'] == false ? 'enable' : 'disable', child: Text(e['is_active'] == false ? 'إعادة تفعيل' : 'إيقاف الحساب')),
                              const PopupMenuItem(value: 'remove', child: Text('إزالة من الشركة')),
                            ],
                          )
                        : null,
                  ),
                ),
              )
              .toList(),
        );
  Widget _settings(bool privacy) {
    final fields = privacy
        ? {
            'profile_visible': 'إظهار الملف الشخصي',
            'show_phone': 'إظهار رقم الهاتف',
            'show_activity': 'إظهار النشاط',
            'login_alerts': 'تنبيهات تسجيل الدخول',
          }
        : {
            'notify_orders': 'إشعارات الطلبات',
            'notify_promotions': 'العروض والتحديثات',
            'notify_messages': 'الرسائل',
            'push_enabled': 'الإشعارات الفورية',
            'haptics': 'الاهتزاز',
          };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _hero(
          privacy ? 'الخصوصية والأمان' : 'الإعدادات',
          privacy
              ? 'تحكم بما يظهر للآخرين وتنبيهات الأمان.'
              : 'خصص تجربة طلبي والتنبيهات.',
        ),
        ...fields.entries.map((e) {
          final v = prefs[e.key];
          return SwitchListTile(
            title: Text(e.value),
            value: v is bool ? v : false,
            onChanged: (b) => savePrefs(e.key, b),
          );
        }),
        if (!privacy)
          ListTile(
            title: const Text('لغة التطبيق'),
            subtitle: Text(prefs['language'] == 'en' ? 'English' : 'العربية'),
            trailing: DropdownButton<String>(
              value: (prefs['language'] == 'en' ? 'en' : 'ar'),
              items: const [
                DropdownMenuItem(value: 'ar', child: Text('العربية')),
                DropdownMenuItem(value: 'en', child: Text('English')),
              ],
              onChanged: (v) => savePrefs('language', v ?? 'ar'),
            ),
          ),
      ],
    );
  }

  Widget _following() => rows.isEmpty
      ? _empty('لا تتابع أي حسابات بعد.')
      : Column(
          children: rows
              .map(
                (p) => Card(
                  child: ListTile(
                    leading: const CircleAvatar(child: Icon(Icons.person)),
                    title: Text(p['name']?.toString() ?? 'حساب'),
                    subtitle: Text(p['role']?.toString() ?? ''),
                  ),
                ),
              )
              .toList(),
        );
  Widget _profile() {
    final u = widget.user;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _hero(u['name']?.toString() ?? 'حسابي', u['phone']?.toString() ?? ''),
        _tile('تعديل الاسم', 'تحديث بيانات الحساب', Icons.edit, () async {
          final n = await ask('تعديل الاسم', 'الاسم الجديد');
          if (n != null && n.isNotEmpty)
            await act(() => widget.api.patch('/profile', data: {'name': n}));
        }),
        _tile(
          'عناويني',
          'إدارة أماكن التوصيل',
          Icons.location_on,
          () => Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => TalabeFeaturePage(
                page: 'addresses',
                api: widget.api,
                user: widget.user,
              ),
            ),
          ),
        ),
        _tile(
          'الإعدادات',
          'اللغة والإشعارات',
          Icons.settings,
          () => Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => TalabeFeaturePage(
                page: 'settings',
                api: widget.api,
                user: widget.user,
              ),
            ),
          ),
        ),
        _tile(
          'الخصوصية والأمان',
          'إعدادات ظهور بياناتك',
          Icons.security,
          () => Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => TalabeFeaturePage(
                page: 'privacy',
                api: widget.api,
                user: widget.user,
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _rate() {
    final id = TextEditingController();
    final comment = TextEditingController();
    int stars = 5;
    return StatefulBuilder(
      builder: (ctx, setLocal) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _hero('تقييم السائق', 'شارك تجربتك بعد اكتمال التوصيل.'),
          TextField(
            controller: id,
            decoration: const InputDecoration(labelText: 'معرّف السائق'),
          ),
          const SizedBox(height: 10),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: List.generate(
              5,
              (i) => IconButton(
                onPressed: () => setLocal(() => stars = i + 1),
                icon: Icon(
                  i < stars ? Icons.star : Icons.star_border,
                  color: _orange,
                  size: 32,
                ),
              ),
            ),
          ),
          TextField(
            controller: comment,
            maxLines: 3,
            decoration: const InputDecoration(labelText: 'تعليقك (اختياري)'),
          ),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: () => act(
              () => widget.api.post(
                '/ratings',
                data: {
                  'targetId': id.text.trim(),
                  'targetType': 'driver',
                  'stars': stars,
                  'comment': comment.text.trim(),
                },
              ),
            ),
            child: const Text('إرسال التقييم'),
          ),
        ],
      ),
    );
  }

  Widget _hero(String t, String s) => Container(
        margin: const EdgeInsets.only(bottom: 14),
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(
          gradient: const LinearGradient(
            colors: [Color(0xFFFFF0E5), Color(0xFFFFFFFF)],
          ),
          borderRadius: BorderRadius.circular(20),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              t,
              style: const TextStyle(
                fontSize: 23,
                fontWeight: FontWeight.w900,
                color: _ink,
              ),
            ),
            const SizedBox(height: 5),
            Text(s, style: const TextStyle(color: Colors.black54)),
          ],
        ),
      );
  Widget _tile(String t, String s, IconData i, VoidCallback onTap) => Card(
        child: ListTile(
          minVerticalPadding: 10,
          leading: CircleAvatar(
            backgroundColor: const Color(0xFFFFEBDD),
            child: Icon(i, color: _orange),
          ),
          title: Text(t, style: const TextStyle(fontWeight: FontWeight.bold)),
          subtitle: Text(s),
          trailing: const Icon(Icons.chevron_left),
          onTap: onTap,
        ),
      );
  Widget _stat(String t, dynamic v) => Card(
        child: ListTile(
          title: Text(t),
          trailing: Text(
            v.toString(),
            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 18),
          ),
        ),
      );
  Widget _empty(String t) => Padding(
        padding: const EdgeInsets.all(28),
        child: Center(
          child: Text(
            t,
            textAlign: TextAlign.center,
            style: const TextStyle(color: Colors.black54),
          ),
        ),
      );
  Widget _error(String t) => Container(
        padding: const EdgeInsets.all(12),
        margin: const EdgeInsets.only(bottom: 12),
        decoration: BoxDecoration(
          color: const Color(0xFFFFEEEE),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Text(t, style: const TextStyle(color: Color(0xFFB42318))),
      );
  Widget _status(String s) => Align(
        alignment: Alignment.centerRight,
        child: Chip(
          label: Text(
            {
                  'pending': 'قيد الانتظار',
                  'accepted': 'تم القبول',
                  'picked_up': 'تم الاستلام',
                  'on_the_way': 'في الطريق',
                  'delivered': 'تم التسليم',
                  'cancelled': 'ملغي',
                }[s] ??
                s,
          ),
          backgroundColor: const Color(0xFFFFEBDD),
        ),
      );
  void _info(String t, String s) => showDialog(
        context: context,
        builder: (c) => AlertDialog(
          title: Text(t),
          content: Text(s),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(c),
              child: const Text('حسناً'),
            ),
          ],
        ),
      );
}
