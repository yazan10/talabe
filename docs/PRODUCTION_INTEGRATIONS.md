# Talabe mobile operations: production setup

## Driver dispatch and live location
- Drivers must have a verified licence and switch availability on.
- The app sends foreground GPS coordinates to `PUT /api/drivers/location`.
- Drivers fetch unassigned orders from `GET /api/orders/open` and claim them with `POST /api/orders/:id/claim`. Claiming is atomic in PostgreSQL so two drivers cannot claim the same order.
- Customers and assigned drivers can read `GET /api/orders/:id/tracking`.
- Location updates are foreground-only in this release. Background tracking requires Android foreground-service configuration, iOS background location entitlement/review, privacy disclosures and device testing.

## Push notifications
The database migration creates `push_devices`, but real push delivery is not active until Firebase is configured:
1. Create a Firebase project and register Android and iOS apps using the exact application IDs.
2. Add the generated FlutterFire configuration to the mobile project (do not commit service-account private keys).
3. Configure Firebase Cloud Messaging on Android and APNs credentials for iOS.
4. Add server-side Firebase Admin credentials as Vercel encrypted environment variables and implement token fan-out from notification creation.
Until this is done, notifications remain available through the authenticated in-app notifications endpoint; they are not guaranteed to arrive while the app is closed.

## Online payments
No payment processor or merchant account has been selected/configured. The current `payment-methods` endpoint is only a saved-method display feature and is not a card processor. Do not collect or store full card numbers or CVV. Before enabling checkout:
1. Select a payment provider that onboards merchants in Palestine and supports ILS (confirm availability and settlement directly with the provider).
2. Obtain merchant/API credentials and webhook signing secret.
3. Implement server-created checkout sessions, signed webhook verification, idempotent payment status updates and refunds.
4. Keep card entry on the provider's hosted checkout/SDK; never send PAN/CVV through Talabe API.
The `payment_attempts` table is groundwork only; it does not charge customers.

## Cart and order totals
Order line items are stored as a JSON snapshot in `orders.items`. For production pricing, the backend must calculate prices from a trusted company catalogue/menu instead of trusting prices sent by a mobile client. The current general delivery request flow is not a merchant catalogue checkout.

## Database migration
Apply `db/migrations/0003_dispatch_tracking_payments.sql` to the Neon database before deploying the API changes.
