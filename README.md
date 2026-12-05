# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.

## Content data and configuration

Page components read homepage, show, podcast, mix, and news records from Supabase through `src/data/contentRepository.js`. The `src/data/local/` modules provide editorial presentation copy and empty-list defaults; they are not production content records. Directory records use a shared `items` and `featuredSlug` shape, with category-specific fields on each item.

`src/data/useContentQuery.js` provides loading, error, and retry states for repository queries. Local/deployment Supabase client configuration is supplied through `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; never place a service-role key in frontend configuration.

Station identity, contact details, and social links are kept in `src/config/site.js`. The optional radio stream URL remains configured through `VITE_RADIO_STREAM_URL` in `src/config/radio.js`.

## Admin analytics

The `/admin/analytics` page and dashboard summary require an active Master Admin or the explicit `analytics.read` permission. Aggregated content and administration counts are fetched by the Media API after it verifies the signed-in admin; browser code never receives the service-role key.

Public page views are submitted to the Media API with a random per-tab session ID. The event table stores only the route path, coarse device category, referring hostname, timestamps and random event/session IDs. It does not store IP addresses, raw user-agent strings, query strings, message contents, or authenticated identities. Obvious bot traffic is ignored and the endpoint is rate-limited. Events expire after 90 days; the scheduled database cleanup removes expired rows. Visitor totals represent anonymous tab sessions, not unique people.

The analytics migrations are `supabase/migrations/20261205120000_admin_analytics.sql` and `supabase/migrations/20261206120000_radio_listener_analytics.sql`. Both are applied to the local Supabase database. Radio snapshots and website events have RLS enabled with no anonymous or authenticated table access; the trusted Media API performs radio snapshot recording and aggregation.

To enable live listener and now-playing values, configure all three variables in the Media API server environment from the actual AzuraCast installation:

```text
AZURACAST_BASE_URL=https://your-azuracast-host
AZURACAST_STATION_ID=your-station-id-or-shortcode
AZURACAST_API_KEY=your-read-only-azuracast-api-key
```

AzuraCast credentials remain server-only; do not use `VITE_` names for them. Configure `VITE_MEDIA_API_URL` for the website deployment so the browser can reach the Media API. The dashboard polls live data every 30 seconds, while the Media API records one listener snapshot per minute. Historical peak values are observed sample maxima. Listening hours are estimates from trapezoid integration between snapshots; gaps longer than three minutes add no hours. Trends represent average concurrent listeners, not unique people or sessions. These values remain empty until the collector records real AzuraCast responses. The Media API's local `.env.example` and README document the settings and limits. Content popularity is based on published detail-page views; audio play events are not collected.
