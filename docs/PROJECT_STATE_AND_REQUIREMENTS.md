# طلبي | Talabe — Project State & Product Requirements

Last consolidated: 2026-12-09

This document preserves the product direction and decisions collected across Talabe planning and implementation conversations. It supplements the code and existing technical documentation; it does not replace implementation truth. When this document conflicts with older README text or code, verify the current code and prefer the latest explicit product decision recorded here.

## 1. Product identity

Talabe (طلبي) is a Palestinian delivery platform connecting:
- Customers who request deliveries.
- Independent drivers and drivers working with companies.
- Businesses such as restaurants, shops, supermarkets, and other merchants.

Talabe is a standalone product and repository. Production web/API URL currently referenced in project context: https://talabe.vercel.app.

## 2. Product direction

The latest product direction is **mobile-app first**:
- Build the customer/driver/company experience as Flutter + Dart applications for Android and iOS.
- The web presence should be limited to essential public information such as policies, help, and support, rather than being the primary product experience.
- Keep the existing Vercel deployment and Neon database. Do not replace or migrate them without an explicit decision.
- Share backend/API behavior and design tokens between the mobile clients where practical.

The current repository README describes an existing React 19 + Vite + TypeScript web application and a Flutter mobile app as planned. Treat that README section as historical until the current repository implementation is audited and reconciled with the mobile-first direction.

## 3. Accounts and onboarding

Account roles:
- Customer.
- Independent driver.
- Company/business, with company staff and drivers.

Registration and login requirements:
- Support registration and sign-in using either email or phone number.
- Current initial service country: Palestine only.
- Location selection should include cities/areas in the West Bank, with a locality/town/village field beneath the city selection.
- Keep the location model extensible so additional cities and regions can be added later.
- The latest website registration update added email-based registration and live Palestine location selection for customer, driver, and company accounts (commit 4364d16040e687eb92da6fa66bf0e0edbd35cd9f).
- Preserve secure password hashing and HTTP-only session handling already described by the repository's backend documentation. Never commit secrets, tokens, passwords, or database connection values.

## 4. Location-aware delivery and driver matching

The driver dispatch/matching logic should consider the customer's location and the driver's location. The goal is to prioritize suitable nearby drivers and make open delivery requests available to drivers who can serve them.

The app roadmap includes:
- Live GPS/location tracking.
- Drivers receiving open requests and accepting them.
- A real-time order status flow.
- Customer/driver communication.
- Real payment integration and push notifications as later production integrations.

Do not represent mock GPS, sample drivers, simulated payment, or local demo notifications as production functionality.

## 5. Main app navigation and screens

Required product areas include:
- Home.
- New request/order.
- My orders.
- Cart.
- Favorites.
- Wallet.
- Profile and settings.
- Map / Wajhati (وجهتي).
- Chat between customer and driver.

Important page boundaries:
- **Wajhati is the map/destination page. It is not the wallet.**
- **Wallet is a separate, independent page.**
- Do not merge wallet content into the map page or use the map page as a wallet shortcut.

Navigation and layout requirements:
- A fixed mobile bottom navigation bar.
- On the home screen, category/section shortcuts should be arranged in a horizontally scrollable strip rather than a long vertical stack.
- Do not duplicate sections or category shortcuts.
- Keep related quick actions such as orders, cart, and favorites visually grouped.
- The new-request action should be a compact, attractive square control rather than an oversized button.
- Profile should include a clear settings entry and the settings area should contain the necessary account/app preferences.
- The chat experience should be focused on the customer-driver conversation.

## 6. Visual identity and UX

Current approved direction:
- Primary palette: orange and burgundy; avoid default Android/Material color styling.
- Use the Talabe app icon already supplied by the user: orange rounded-square icon with a white delivery van, orange location pin, and dark navy wheels. Do not replace it without approval.
- Arabic typography: IBM Plex Arabic, weight 700 for the main app typography direction.
- Design should feel polished, coherent, mobile-native, and uncluttered.
- Avoid duplicate content blocks and excessive vertical stacking.

## 7. Backend, database, and deployment constraints

Known project architecture from the repository README:
- Vercel serverless API routes under `api/[...route].ts`.
- Neon PostgreSQL database for Talabe, separate from Wasla.
- Server-only environment variable names documented in the README: `TALABE_DATABASE_URL` and `TALABE_ADMIN_KEY`.
- The existing Vercel deployment is expected to deploy updates from `main`.

Hard constraints:
- Preserve the existing Vercel project/deployment.
- Preserve the existing Neon database and its configuration.
- Do not print, expose, or commit environment variable values or credentials.
- Do not migrate the backend or replace the database without explicit approval.
- Review API routing and authentication changes carefully; previous fixes addressed Vercel security challenge responses, safe JSON parsing, empty session responses, and admin bearer-token parsing.

## 8. Current repository snapshot

Repository: https://github.com/yazan10/talabe  
Default branch: `main`  
Production URL: https://talabe.vercel.app

Latest known commit at the time of this document:
- `4364d16040e687eb92da6fa66bf0e0edbd35cd9f` — Update Talabe website registration; adds email-based registration and live Palestine location selection for customer, driver, and company accounts.
- Previous integration commit: `0adc958b28f6bebf65a873f4dfb4f43fc74c7fcf` — merge of app and website updates, including email-or-phone login, API routing, and Flutter app workflows.

The README currently records these as implemented in the web/backend project:
- Core project structure and design system.
- Landing, login, registration, and role-specific dashboards.
- Vercel readiness and a separate Neon PostgreSQL database.
- HTTP-only sessions and password hashing.
- Delivery requests/statuses, driver availability/GPS data, saved addresses, notifications/preferences, following/ratings, and company/staff accounts.

The README currently lists these as not yet connected or completed:
- Real payment provider and subscription billing.
- Push notification delivery.
- Flutter mobile application.
- Public admin interface.

These checklist items are a repository snapshot, not a substitute for testing the current code. Re-audit before changing their status.

## 9. Next implementation priorities

1. Audit the current repository and reconcile the README with the mobile-first product direction.
2. Inspect the existing Flutter work and establish the Android/iOS app structure without breaking the current API.
3. Implement and verify registration/login flows for customer, driver, and company accounts using email or phone.
4. Complete Palestine-only location selection and location-aware driver matching.
5. Build the agreed app navigation and distinct Home, Orders, Cart, Favorites, Wallet, Profile, Wajhati map, and Chat screens.
6. Replace any mock-only flows with real integrations incrementally: GPS, driver acceptance, push notifications, and payments.
7. Test API/authentication and mobile flows before marking features complete.

## 10. Working rules

- Make changes in small, reviewable commits with descriptive messages.
- Inspect existing code before replacing files or changing architecture.
- Keep secrets out of Git.
- Do not delete existing working features or alter Vercel/Neon configuration as a shortcut.
- Distinguish clearly between implemented, partially implemented, mocked, and planned features.
- Preserve the user's latest explicit product decisions when older documentation disagrees.
