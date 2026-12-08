// ignore_for_file: deprecated_member_use

import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'api_client.dart';

class LiveTrackingPage extends StatefulWidget {
  const LiveTrackingPage({super.key, required this.api, required this.orderId});
  final ApiClient api;
  final String orderId;
  @override
  State<LiveTrackingPage> createState() => _LiveTrackingPageState();
}

class _LiveTrackingPageState extends State<LiveTrackingPage> {
  Timer? timer;
  Map<String, dynamic> tracking = {};
  String? error;
  bool loading = true;

  @override
  void initState() {
    super.initState();
    refresh();
    timer = Timer.periodic(const Duration(seconds: 12), (_) => refresh());
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  double? number(dynamic value) => value == null ? null : double.tryParse(value.toString());

  Future<void> refresh() async {
    try {
      final result = await widget.api.get('/orders/${widget.orderId}/tracking');
      if (!mounted) return;
      setState(() {
        tracking = Map<String, dynamic>.from(result['tracking'] as Map? ?? {});
        error = null;
        loading = false;
      });
    } catch (e) {
      if (mounted) setState(() { error = e.toString(); loading = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    final driverLat = number(tracking['driver_latitude']);
    final driverLng = number(tracking['driver_longitude']);
    final destLat = number(tracking['destination_lat']);
    final destLng = number(tracking['destination_lng']);
    final hasDriver = driverLat != null && driverLng != null;
    final hasDestination = destLat != null && destLng != null;
    final center = hasDriver
        ? LatLng(driverLat, driverLng)
        : hasDestination
            ? LatLng(destLat, destLng)
            : const LatLng(31.9522, 35.2332);
    final markers = <Marker>[
      if (hasDriver) Marker(point: LatLng(driverLat, driverLng), width: 48, height: 48, child: const Icon(Icons.delivery_dining, color: Colors.deepOrange, size: 38)),
      if (hasDestination) Marker(point: LatLng(destLat, destLng), width: 48, height: 48, child: const Icon(Icons.location_pin, color: Colors.red, size: 42)),
    ];
    return Scaffold(
      appBar: AppBar(title: const Text('تتبع الطلب')),
      body: Column(children: [
        if (loading) const LinearProgressIndicator(),
        if (error != null) Padding(padding: const EdgeInsets.all(12), child: Text(error!, style: const TextStyle(color: Colors.red))),
        Expanded(child: FlutterMap(
          options: MapOptions(initialCenter: center, initialZoom: 14),
          children: [
            TileLayer(urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', userAgentPackageName: 'ps.talabe.mobile'),
            MarkerLayer(markers: markers),
            RichAttributionWidget(attributions: [TextSourceAttribution('© OpenStreetMap contributors')]),
          ],
        )),
        SafeArea(top: false, child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text('حالة الطلب: ${tracking['status'] ?? 'جارٍ التحميل'}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 18)),
            Text('السائق: ${tracking['driver_name'] ?? 'بانتظار تعيين سائق'}'),
            Text(hasDriver ? 'آخر تحديث للموقع: ${tracking['last_location_at'] ?? '—'}' : 'لم تصل إحداثيات السائق بعد.'),
            if (!hasDestination) const Text('لم يحدد العميل إحداثيات الوجهة؛ يظهر موقع السائق فقط عند توفره.'),
            OutlinedButton.icon(onPressed: refresh, icon: const Icon(Icons.refresh), label: const Text('تحديث الآن')),
          ]),
        )),
      ]),
    );
  }
}
