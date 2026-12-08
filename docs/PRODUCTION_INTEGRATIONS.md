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
Recommended local onboarding target: Bank of Palestine's LAHZA e-commerce payment gateway. The bank publicly describes support for local and international cards and custom integrations, subject to merchant eligibility and contract approval. This is a recommendation only; no merchant account or API credentials have been supplied, so checkout is not enabled. The current `payment-methods` endpoint is only a saved-method display feature and is not a card processor. Do not collect or store full card numbers or CVV. Before enabling checkout:
1. Apply to Bank of Palestine for its LAHZA e-commerce gateway (or provide another licensed provider chosen by the business). Confirm Talabe's legal/merchant eligibility, ILS settlement, fees, API documentation, sandbox access and webhook specification directly with the bank.
2. Obtain merchant/API credentials and webhook signing secret.
3. Implement server-created checkout sessions, signed webhook verification, idempotent payment status updates and refunds.
4. Keep card entry on the provider's hosted checkout/SDK; never send PAN/CVV through Talabe API.
The `payment_attempts` table is groundwork only; it does not charge customers. The mobile app deliberately does not collect card numbers or CVV while no approved hosted checkout integration exists.

## Cart and order totals
Order line items are stored as a JSON snapshot in `orders.items`. For production pricing, the backend must calculate prices from a trusted company catalogue/menu instead of trusting prices sent by a mobile client. The current general delivery request flow is not a merchant catalogue checkout.

## Database migration
Apply `db/migrations/0003_dispatch_tracking_payments.sql` to the Neon database before deploying the API changes.
