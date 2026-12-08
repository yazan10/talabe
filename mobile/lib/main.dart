// ignore_for_file: deprecated_member_use

import 'dart:async';
import 'dart:convert';

import 'package:geolocator/geolocator.dart';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import 'api_client.dart';
import 'feature_pages.dart';

const orange = Color(0xFFF97316), ink = Color(0xFF172033);
const govs = {
  'jenin': 'جنين',
  'tubas': 'طوباس',
  'tulkarm': 'طولكرم',
  'nablus': 'نابلس',
  'qalqilya': 'قلقيلية',
  'salfit': 'سلفيت',
  'ramallah': 'رام الله والبيرة',
  'jericho': 'أريحا والأغوار',
  'jerusalem': 'القدس',
  'bethlehem': 'بيت لحم',
  'hebron': 'الخليل',
};
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(TalabeApp(api: await ApiClient.create()));
}

class TalabeApp extends StatelessWidget {
  const TalabeApp({super.key, required this.api});
  final ApiClient api;
  @override
  Widget build(BuildContext c) => MaterialApp(
        title: 'طلبي',
        debugShowCheckedModeBanner: false,
        theme: ThemeData(
          useMaterial3: true,
          colorScheme: ColorScheme.fromSeed(seedColor: orange),
          scaffoldBackgroundColor: const Color(0xFFF7F8FA),
          appBarTheme: const AppBarTheme(
            backgroundColor: Color(0xFFF7F8FA),
            foregroundColor: ink,
            elevation: 0,
          ),
          inputDecorationTheme: InputDecorationTheme(
            filled: true,
            fillColor: Colors.white,
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(15)),
          ),
        ),
        builder: (c, w) => Directionality(
          textDirection: TextDirection.rtl,
          child: w ?? const SizedBox(),
        ),
        home: Gate(api: api),
      );
}

class Gate extends StatefulWidget {
  const Gate({super.key, required this.api});
  final ApiClient api;
  @override
  State<Gate> createState() => _GateState();
}

class _GateState extends State<Gate> {
  Map<String, dynamic>? user;
  bool loading = true, showAuth = false, startRegister = false;
  @override
  void initState() {
    super.initState();
    restore();
  }

  Future<void> restore() async {
    try {
      final r = await widget.api.get('/auth/me');
      user = Map<String, dynamic>.from(r['user'] as Map);
    } catch (_) {
      user = null;
    }
    if (mounted) setState(() => loading = false);
  }

  void signed(Map<String, dynamic> u) => setState(() => user = u);
  Future<void> exit() async {
    await widget.api.logout();
    if (mounted) setState(() => user = null);
  }

  @override
  Widget build(BuildContext c) => loading
      ? const Scaffold(body: Center(child: CircularProgressIndicator()))
      : user == null
          ? Login(api: widget.api, onSigned: signed)
          : Dashboard(api: widget.api, user: user!, onExit: exit);
}

class Welcome extends StatelessWidget {
  const Welcome({super.key, required this.onLogin, required this.onRegister});
  final VoidCallback onLogin, onRegister;
  @override
  Widget build(BuildContext context) => Scaffold(
          body: SafeArea(
              child: ListView(padding: const EdgeInsets.all(24), children: [
        const SizedBox(height: 45),
        Container(
            height: 88,
            width: 88,
            alignment: Alignment.center,
            decoration: BoxDecoration(
                color: const Color(0xFFFFEBDD),
                borderRadius: BorderRadius.circular(26)),
            child: const Text('ط',
                style: TextStyle(
                    fontSize: 52, fontWeight: FontWeight.w900, color: orange))),
        const SizedBox(height: 28),
        const Text('طلبي',
            style: TextStyle(
                fontSize: 34, fontWeight: FontWeight.w900, color: ink)),
        const SizedBox(height: 8),
        const Text('خدمات التوصيل التي تحتاجها، في تطبيق واحد.',
            style: TextStyle(fontSize: 18, color: Colors.black54)),
        const SizedBox(height: 26),
        const _WelcomeFeature(
            icon: Icons.storefront,
            title: 'للمستخدمين',
            description: 'أنشئ طلبك وتابع حالة التوصيل.'),
        const _WelcomeFeature(
            icon: Icons.delivery_dining,
            title: 'للسائقين',
            description: 'استقبل الطلبات وتابع عمليات التسليم.'),
        const _WelcomeFeature(
            icon: Icons.business,
            title: 'للشركات',
            description: 'أدر الطلبات والموظفين من مكان واحد.'),
        const SizedBox(height: 24),
        FilledButton(onPressed: onLogin, child: const Text('تسجيل الدخول')),
        const SizedBox(height: 10),
        OutlinedButton(
            onPressed: onRegister, child: const Text('إنشاء حساب جديد'))
      ])));
}

class _WelcomeFeature extends StatelessWidget {
  const _WelcomeFeature(
      {required this.icon, required this.title, required this.description});
  final IconData icon;
  final String title, description;
  @override
  Widget build(BuildContext context) => Card(
      child: ListTile(
          leading: CircleAvatar(
              backgroundColor: const Color(0xFFFFEBDD),
              child: Icon(icon, color: orange)),
          title:
              Text(title, style: const TextStyle(fontWeight: FontWeight.bold)),
          subtitle: Text(description)));
}

class Login extends StatefulWidget {
  const Login(
      {super.key,
      required this.api,
      required this.onSigned,
      this.initialRegister = false});
  final bool initialRegister;
  final ApiClient api;
  final ValueChanged<Map<String, dynamic>> onSigned;
  @override
  State<Login> createState() => _LoginState();
}

class _LoginState extends State<Login> {
  final identifier = TextEditingController(), pass = TextEditingController();
  bool busy = false, register = false;
  String? error;
  @override
  void initState() {
    super.initState();
    register = widget.initialRegister;
  }

  @override
  void dispose() {
    identifier.dispose();
    pass.dispose();
    super.dispose();
  }

  Future<void> login() async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final r = await widget.api.post(
        '/auth/login',
        data: {'identifier': identifier.text.trim(), 'password': pass.text},
      );
      widget.onSigned(Map<String, dynamic>.from(r['user'] as Map));
    } catch (e) {
      setState(() => error = e.toString());
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext c) => Scaffold(
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 440),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Container(
                      height: 72,
                      width: 72,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: const Color(0xFFFFEBDD),
                        borderRadius: BorderRadius.circular(23),
                      ),
                      child: const Text(
                        'ط',
                        style: TextStyle(
                          fontSize: 40,
                          fontWeight: FontWeight.w900,
                          color: orange,
                        ),
                      ),
                    ),
                    const SizedBox(height: 24),
                    Text(
                      register ? 'إنشاء حساب جديد' : 'أهلاً في طلبي',
                      style: const TextStyle(
                        fontSize: 28,
                        fontWeight: FontWeight.w900,
                        color: ink,
                      ),
                    ),
                    const SizedBox(height: 20),
                    if (register)
                      Register(api: widget.api, onSigned: widget.onSigned)
                    else ...[
                      TextField(
                        controller: identifier,
                        keyboardType: TextInputType.emailAddress,
                        decoration: const InputDecoration(
                          labelText: 'رقم الهاتف أو البريد الإلكتروني',
                          prefixIcon: Icon(Icons.alternate_email),
                        ),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: pass,
                        obscureText: true,
                        decoration: const InputDecoration(
                          labelText: 'كلمة المرور',
                          prefixIcon: Icon(Icons.lock),
                        ),
                      ),
                      if (error != null) ErrorText(error!),
                      const SizedBox(height: 16),
                      FilledButton(
                        onPressed: busy ? null : login,
                        child: busy
                            ? const CircularProgressIndicator(
                                color: Colors.white)
                            : const Text('تسجيل الدخول'),
                      ),
                    ],
                    TextButton(
                      onPressed: () => setState(() {
                        register = !register;
                        error = null;
                      }),
                      child: Text(
                        register
                            ? 'عندك حساب؟ سجّل دخول'
                            : 'مستخدم جديد؟ أنشئ حساباً',
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
}

class Register extends StatefulWidget {
  const Register({super.key, required this.api, required this.onSigned});
  final ApiClient api;
  final ValueChanged<Map<String, dynamic>> onSigned;
  @override
  State<Register> createState() => _RegisterState();
}

class _RegisterState extends State<Register> {
  final name = TextEditingController(),
      phone = TextEditingController(),
      email = TextEditingController(),
      pass = TextEditingController(),
      address = TextEditingController();
  String role = 'user', gov = 'nablus', vehicle = 'motorcycle';
  String? license, error;
  bool busy = false;
  @override
  void dispose() {
    name.dispose();
    phone.dispose();
    email.dispose();
    pass.dispose();
    address.dispose();
    super.dispose();
  }

  Future<void> pick() async {
    final f = await ImagePicker().pickImage(
      source: ImageSource.gallery,
      imageQuality: 60,
      maxWidth: 1100,
    );
    if (f != null) {
      final bytes = await f.readAsBytes();
      setState(() => license = 'data:image/jpeg;base64,' + base64Encode(bytes));
    }
  }

  Future<void> submit() async {
    if (name.text.trim().isEmpty ||
        (phone.text.trim().isEmpty && email.text.trim().isEmpty) ||
        pass.text.length < 8) {
      setState(() => error =
          'أدخل رقم الهاتف أو البريد الإلكتروني، وكلمة مرور من 8 أحرف على الأقل.');
      return;
    }
    if (role == 'driver' && license == null) {
      setState(() => error = 'صورة الرخصة مطلوبة للسائق.');
      return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final r = await widget.api.post(
        '/auth/register',
        data: {
          'name': name.text.trim(),
          if (phone.text.trim().isNotEmpty) 'phone': phone.text.trim(),
          if (email.text.trim().isNotEmpty) 'email': email.text.trim(),
          'password': pass.text,
          'role': role,
          'governorateId': gov,
          if (role == 'driver') 'vehicleType': vehicle,
          if (role == 'driver') 'licenseImageUrl': license,
          if (role == 'company') 'companyType': 'other',
          if (role == 'company') 'address': address.text.trim(),
        },
      );
      widget.onSigned(Map<String, dynamic>.from(r['user'] as Map));
    } catch (e) {
      setState(() => error = e.toString());
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext c) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TextField(
            controller: name,
            decoration: const InputDecoration(
              labelText: 'الاسم الكامل / اسم الشركة',
            ),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: phone,
            keyboardType: TextInputType.phone,
            decoration: const InputDecoration(
                labelText: 'رقم الهاتف (اختياري إذا أدخلت البريد)'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: email,
            keyboardType: TextInputType.emailAddress,
            decoration: const InputDecoration(
                labelText: 'البريد الإلكتروني (اختياري إذا أدخلت الهاتف)'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: pass,
            obscureText: true,
            decoration: const InputDecoration(labelText: 'كلمة المرور'),
          ),
          const SizedBox(height: 10),
          DropdownButtonFormField(
            value: role,
            decoration: const InputDecoration(labelText: 'نوع الحساب'),
            items: const [
              DropdownMenuItem(value: 'user', child: Text('مستخدم')),
              DropdownMenuItem(value: 'driver', child: Text('سائق')),
              DropdownMenuItem(value: 'company', child: Text('شركة / مصلحة')),
            ],
            onChanged: (v) => setState(() => role = v ?? 'user'),
          ),
          const SizedBox(height: 10),
          DropdownButtonFormField(
            value: gov,
            decoration: const InputDecoration(labelText: 'المحافظة'),
            items: govs.entries
                .map(
                    (e) => DropdownMenuItem(value: e.key, child: Text(e.value)))
                .toList(),
            onChanged: (v) => setState(() => gov = v ?? 'nablus'),
          ),
          if (role == 'driver') ...[
            const SizedBox(height: 10),
            DropdownButtonFormField(
              value: vehicle,
              decoration: const InputDecoration(labelText: 'نوع المركبة'),
              items: const [
                DropdownMenuItem(
                    value: 'motorcycle', child: Text('دراجة نارية')),
                DropdownMenuItem(value: 'car', child: Text('سيارة')),
                DropdownMenuItem(value: 'scooter', child: Text('سكوتر')),
                DropdownMenuItem(
                  value: 'electric_bike',
                  child: Text('دراجة كهربائية'),
                ),
              ],
              onChanged: (v) => setState(() => vehicle = v ?? 'motorcycle'),
            ),
            OutlinedButton.icon(
              onPressed: pick,
              icon: const Icon(Icons.upload),
              label: Text(
                license == null ? 'إرفاق رخصة القيادة' : 'تم إرفاق الرخصة',
              ),
            ),
          ],
          if (role == 'company')
            TextField(
              controller: address,
              decoration: const InputDecoration(labelText: 'عنوان الشركة'),
            ),
          if (error != null) ErrorText(error!),
          const SizedBox(height: 14),
          FilledButton(
            onPressed: busy ? null : submit,
            child: busy
                ? const CircularProgressIndicator(color: Colors.white)
                : const Text('إنشاء الحساب'),
          ),
        ],
      );
}

class Dashboard extends StatefulWidget {
  const Dashboard({
    super.key,
    required this.api,
    required this.user,
    required this.onExit,
  });
  final ApiClient api;
  final Map<String, dynamic> user;
  final Future<void> Function() onExit;
  @override
  State<Dashboard> createState() => _DashboardState();
}

class _DashboardState extends State<Dashboard> {
  int tab = 0;
  bool loading = true;
  String? error;
  List<Map<String, dynamic>> orders = [];
  Map<String, dynamic> wallet = {};
  Timer? _locationTimer;
  Timer? _notificationTimer;
  final Set<String> _seenNotificationIds = {};
  bool _notificationsPrimed = false;
  bool _driverOnline = false;
  String get role => widget.user['role']?.toString() ?? 'user';
  @override
  void initState() {
    super.initState();
    _driverOnline = widget.user['online'] == true;
    load();
    pollNotifications();
    _notificationTimer = Timer.periodic(const Duration(seconds: 20), (_) => pollNotifications());
    if (role == 'driver') {
      _locationTimer = Timer.periodic(const Duration(seconds: 20), (_) => sendLocation());
    }
  }

  @override
  void dispose() {
    _locationTimer?.cancel();
    _notificationTimer?.cancel();
    super.dispose();
  }

  Future<Position?> currentPosition() async {
    if (!await Geolocator.isLocationServiceEnabled()) return null;
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) permission = await Geolocator.requestPermission();
    if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) return null;
    return Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 12)));
  }

  Future<void> pollNotifications() async {
    try {
      final result = await widget.api.get('/notifications');
      final items = (result['notifications'] as List? ?? []);
      if (!_notificationsPrimed) {
        for (final item in items) {
          if (item is Map && item['id'] != null) _seenNotificationIds.add(item['id'].toString());
        }
        _notificationsPrimed = true;
        return;
      }
      for (final item in items.reversed) {
        if (item is! Map || item['id'] == null) continue;
        final id = item['id'].toString();
        if (_seenNotificationIds.add(id) && mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('${item['title'] ?? 'إشعار جديد'}: ${item['body'] ?? ''}')),
          );
        }
      }
    } catch (_) {}
  }

  Future<void> sendLocation() async {
    if (!_driverOnline || !mounted) return;
    try {
      final position = await currentPosition();
      if (position == null) return;
      await widget.api.put('/drivers/location', data: {'latitude': position.latitude, 'longitude': position.longitude});
    } catch (_) {}
  }

  Future<void> load() async {
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final r = await widget.api.get('/orders');
      orders = (r['orders'] as List? ?? [])
          .map((x) => Map<String, dynamic>.from(x as Map))
          .toList();
      final w = await widget.api.get('/wallet');
      wallet = Map<String, dynamic>.from(w['account'] as Map? ?? {});
    } catch (e) {
      error = e.toString();
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> presence(bool v) async {
    try {
      Position? position;
      if (v) {
        position = await currentPosition();
        if (position == null) throw Exception('فعّل صلاحية الموقع GPS لتشغيل استقبال الطلبات.');
      }
      await widget.api.put('/drivers/presence', data: {'online': v, if (position != null) 'latitude': position.latitude, if (position != null) 'longitude': position.longitude});
      _driverOnline = v;
      await load();
    } catch (e) {
      setState(() => error = e.toString());
    }
  }

  Future<void> advance(Map<String, dynamic> o) async {
    const steps = {
      'pending': 'accepted',
      'accepted': 'picked_up',
      'picked_up': 'on_the_way',
      'on_the_way': 'delivered',
    };
    final next = steps[o['status']];
    if (next == null) return;
    try {
      await widget.api.patch(
        '/orders/' + o['id'].toString() + '/status',
        data: {'status': next},
      );
      await load();
    } catch (e) {
      setState(() => error = e.toString());
    }
  }

  Future<void> newOrder() async {
    final address = TextEditingController();
    final addressOk = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('طلب توصيل جديد'),
        content: TextField(controller: address, decoration: const InputDecoration(labelText: 'عنوان التوصيل')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('إلغاء')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('متابعة')),
        ],
      ),
    );
    if (!mounted) { address.dispose(); return; }
    if (addressOk != true || address.text.trim().isEmpty) { address.dispose(); return; }
    final items = <Map<String, dynamic>>[];
    while (items.length < 30) {
      final name = TextEditingController();
      final nameOk = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: Text('الصنف ${items.length + 1}'),
          content: TextField(controller: name, decoration: const InputDecoration(labelText: 'اسم المنتج (اتركه فارغاً للإنهاء)')),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('إنهاء الأصناف')),
            FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('إضافة')),
          ],
        ),
      );
      if (!mounted) { name.dispose(); address.dispose(); return; }
      if (nameOk != true || name.text.trim().isEmpty) { name.dispose(); break; }
      final price = TextEditingController();
      final qty = TextEditingController(text: '1');
      final lineOk = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: Text(name.text.trim()),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: price, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'السعر التقديري بالشيكل')),
            TextField(controller: qty, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'الكمية')),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('إلغاء')),
            FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('حفظ الصنف')),
          ],
        ),
      );
      if (!mounted) { price.dispose(); qty.dispose(); name.dispose(); address.dispose(); return; }
      final p = double.tryParse(price.text.replaceAll(',', '.'));
      final q = int.tryParse(qty.text);
      if (lineOk == true && p != null && p >= 0 && q != null && q > 0 && q <= 999) {
        items.add({'name': name.text.trim(), 'price': p, 'quantity': q});
      } else if (lineOk == true) {
        setState(() => error = 'تحقق من السعر والكمية للصنف.');
        price.dispose(); qty.dispose(); name.dispose(); break;
      }
      price.dispose(); qty.dispose(); name.dispose();
    }
    final notes = TextEditingController();
    final notesOk = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('ملاحظات الطلب'),
        content: TextField(controller: notes, maxLines: 3, decoration: const InputDecoration(labelText: 'تفاصيل إضافية (اختياري)')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('تخطي')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('إرسال الطلب')),
        ],
      ),
    );
    if (!mounted) { address.dispose(); notes.dispose(); return; }
    Position? destinationPosition;
    try { destinationPosition = await currentPosition(); } catch (_) {}
    if (!mounted) { address.dispose(); notes.dispose(); return; }
    if (notesOk != null) {
      try {
        await widget.api.post('/orders', data: {
          'address': address.text.trim(),
          'items': items,
          'notes': notes.text.trim(),
          'governorateId': widget.user['governorateId'],
          if (destinationPosition != null) 'destinationLat': destinationPosition.latitude,
          if (destinationPosition != null) 'destinationLng': destinationPosition.longitude,
        });
        await load();
      } catch (e) { if (mounted) setState(() => error = e.toString()); }
    }
    address.dispose(); notes.dispose();
  }

  @override
  Widget build(BuildContext c) {
    final page = tab == 0
        ? home()
        : tab == 1
            ? orderList()
            : profile();
    return Scaffold(
      appBar: AppBar(
        title: const Text(
          'طلبي',
          style: TextStyle(fontWeight: FontWeight.w900),
        ),
        actions: [
          IconButton(
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => TalabeFeaturePage(
                  page: 'notifications',
                  api: widget.api,
                  user: widget.user,
                ),
              ),
            ),
            icon: const Icon(Icons.notifications_none),
          ),
          IconButton(onPressed: load, icon: const Icon(Icons.refresh)),
        ],
      ),
      drawer: _pagesDrawer(),
      body: RefreshIndicator(
        onRefresh: load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (error != null) ErrorText(error!),
            if (loading) const LinearProgressIndicator(),
            page,
          ],
        ),
      ),
      floatingActionButton: role == 'user' && tab == 0
          ? FloatingActionButton.extended(
              onPressed: newOrder,
              icon: const Icon(Icons.add),
              label: const Text('طلب جديد'),
            )
          : null,
      bottomNavigationBar: NavigationBar(
        selectedIndex: tab,
        onDestinationSelected: (v) => setState(() => tab = v),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.home_outlined),
            label: 'الرئيسية',
          ),
          NavigationDestination(
            icon: Icon(Icons.receipt_long),
            label: 'الطلبات',
          ),
          NavigationDestination(
            icon: Icon(Icons.person_outline),
            label: 'حسابي',
          ),
        ],
      ),
    );
  }

  Widget _pagesDrawer() => Drawer(
        child: SafeArea(
          child: ListView(
            padding: EdgeInsets.zero,
            children: [
              const DrawerHeader(
                decoration: BoxDecoration(color: Color(0xFFFFEBDD)),
                child: Align(
                  alignment: Alignment.bottomRight,
                  child: Text(
                    'طلبي\nكل خدماتك في مكان واحد',
                    style: TextStyle(
                      fontSize: 22,
                      fontWeight: FontWeight.w900,
                      color: ink,
                    ),
                  ),
                ),
              ),
              ...[
                ('الرئيسية', 'home', Icons.home),
                ('وجهتي', 'destination', Icons.map),
                if (role == 'driver') ('الطلبات المتاحة', 'open_orders', Icons.local_shipping),
                ('طلباتي', 'orders', Icons.receipt_long),
                ('طلب جديد', 'new_order', Icons.add_box),
                ('حسابي', 'profile', Icons.person),
                ('المحفظة', 'wallet', Icons.account_balance_wallet),
                ('العناوين', 'addresses', Icons.location_on),
                ('وسائل الدفع', 'payments', Icons.credit_card),
                ('الإشعارات', 'notifications', Icons.notifications),
                ('الإعدادات', 'settings', Icons.settings),
                ('الخصوصية والأمان', 'privacy', Icons.security),
                ('تقييم السائق', 'rate', Icons.star),
                ('المتابعة', 'following', Icons.people),
                if (role == 'company' || role == 'employee')
                  ('لوحة الشركة', 'company', Icons.business),
                if (role == 'company' || role == 'employee')
                  ('الموظفون', 'employees', Icons.groups),
                if (role == 'driver')
                  ('لوحة السائق', 'driver', Icons.delivery_dining),
                if (role == 'user') ('لوحة المستخدم', 'user', Icons.dashboard),
              ].map(
                (e) => ListTile(
                  leading: Icon(e.$3, color: orange),
                  title: Text(e.$1),
                  onTap: () {
                    Navigator.pop(context);
                    if (e.$2 == 'home') {
                      setState(() => tab = 0);
                      return;
                    }
                    Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => TalabeFeaturePage(
                          page: e.$2,
                          api: widget.api,
                          user: widget.user,
                        ),
                      ),
                    );
                  },
                ),
              ),
              const Divider(),
              ListTile(
                leading: const Icon(Icons.logout),
                title: const Text('تسجيل الخروج'),
                onTap: widget.onExit,
              ),
            ],
          ),
        ),
      );

  Widget home() {
    final active = orders
        .where(
          (o) => [
            'pending',
            'accepted',
            'picked_up',
            'on_the_way',
          ].contains(o['status']),
        )
        .length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: 14),
        Text(
          'أهلاً، ' + (widget.user['name'] ?? '') + ' 👋',
          style: const TextStyle(
            fontSize: 25,
            fontWeight: FontWeight.w900,
            color: ink,
          ),
        ),
        const SizedBox(height: 8),
        Text(
          role == 'driver' ? 'لوحة السائق' : 'خدمات التوصيل في مكان واحد',
          style: const TextStyle(color: Colors.grey),
        ),
        if (role == 'driver')
          Card(
            child: SwitchListTile(
              title: const Text('استقبال الطلبات'),
              value: widget.user['online'] == true,
              onChanged: presence,
            ),
          ),
        if (role == 'user')
          Card(
            child: ListTile(
              leading: const Icon(Icons.local_shipping, color: orange),
              title: const Text('اطلب توصيل'),
              subtitle: const Text('أرسل طلبك وتابع حالته'),
              trailing: const Icon(Icons.chevron_left),
              onTap: newOrder,
            ),
          ),
        const SizedBox(height: 10),
        Card(
          child: ListTile(
            title: const Text('الطلبات الحالية'),
            leading: const Icon(Icons.receipt_long, color: orange),
            trailing: Text(active.toString()),
          ),
        ),
        Card(
          child: ListTile(
            title: const Text('رصيد المحفظة'),
            leading: const Icon(Icons.account_balance_wallet, color: orange),
            trailing: Text(
              (wallet['balance'] ?? 0).toString() +
                  ' ' +
                  (wallet['currency'] ?? 'ILS').toString(),
            ),
          ),
        ),
        const SizedBox(height: 16),
        const Text(
          'آخر الطلبات',
          style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18),
        ),
        ...orders.take(3).map(orderCard),
      ],
    );
  }

  Widget orderList() => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const SizedBox(height: 12),
          const Text(
            'طلباتي',
            style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
          ),
          ...orders.map(orderCard),
        ],
      );
  Widget orderCard(Map<String, dynamic> o) {
    const labels = {
      'pending': 'قيد الانتظار',
      'accepted': 'تم القبول',
      'picked_up': 'تم الاستلام',
      'on_the_way': 'قيد التوصيل',
      'delivered': 'تم التسليم',
      'cancelled': 'ملغي',
    };
    const next = {
      'pending': 'قبول الطلب',
      'accepted': 'استلام الطلب',
      'picked_up': 'بدء التوصيل',
      'on_the_way': 'تأكيد التسليم',
    };
    final status = o['status']?.toString() ?? 'pending';
    final id = o['id']?.toString() ?? '';
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'طلب #' + (id.length > 8 ? id.substring(0, 8) : id),
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                ),
                Text(labels[status] ?? status),
              ],
            ),
            const SizedBox(height: 8),
            Text(o['address']?.toString() ?? '—'),
            if (role == 'driver' && next.containsKey(status))
              FilledButton(
                onPressed: () => advance(o),
                child: Text(next[status]!),
              ),
          ],
        ),
      ),
    );
  }

  Widget profile() => Column(
        children: [
          const SizedBox(height: 18),
          Card(
            child: ListTile(
              title: Text(widget.user['name']?.toString() ?? ''),
              subtitle: Text(widget.user['phone']?.toString() ?? ''),
              leading: const CircleAvatar(child: Icon(Icons.person)),
            ),
          ),
          Card(
            child: ListTile(
              title: const Text('نوع الحساب'),
              subtitle: Text(
                role == 'driver'
                    ? 'سائق'
                    : role == 'company'
                        ? 'شركة / مصلحة'
                        : 'مستخدم',
              ),
            ),
          ),
          Card(
            child: ListTile(
              title: const Text('المحافظة'),
              subtitle: Text(govs[widget.user['governorateId']] ?? 'غير محددة'),
            ),
          ),
          OutlinedButton.icon(
            onPressed: widget.onExit,
            icon: const Icon(Icons.logout),
            label: const Text('تسجيل الخروج'),
          ),
        ],
      );
}

class ErrorText extends StatelessWidget {
  const ErrorText(this.value, {super.key});
  final String value;
  @override
  Widget build(BuildContext c) => Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: const Color(0xFFFFEEEE),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Text(value, style: const TextStyle(color: Color(0xFFB42318))),
      );
}
