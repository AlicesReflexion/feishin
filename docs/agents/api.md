# API

Server library data layer (Subsonic / OpenSubsonic). Read when adding or changing fetches, mutations, normalize, or query keys.

## Layers

| Layer | Path | Job |
| --- | --- | --- |
| Feature queries / mutations | `src/renderer/features/<feature>/api/`, `.../mutations/` | `queryOptions` / `useMutation`; call `api.controller` |
| Facade | `src/renderer/api` → `controller.ts` | Look up the server and call its controller (`ServerType` only has `SUBSONIC`) |
| Backend client + controller | `src/renderer/api/subsonic/` | HTTP + map to controller endpoints |
| Types + normalize | `src/shared/api/subsonic/` | Zod/types + `*Normalize` → domain |
| Domain contracts | `src/shared/types/domain-types.ts` | `ControllerEndpoint` shapes features rely on |
| Query keys | `src/renderer/api/query-keys.ts` | `[serverId, resource, …]`; use `splitPaginatedQuery` for list/count |

React Query client: `src/renderer/lib/react-query.ts`.

## Add a query

1. Prefer extending the matching `src/renderer/features/<feature>/api/*-api.ts` (or add one beside siblings).
2. Call `api.controller.<method>(…)` — do not invent one-off axios/fetch in UI.
3. Keys from `queryKeys` — keep `serverId` first; invalidate the same keys from mutations.
4. UI uses `useQuery(<feature>Queries.…)` like nearby features.

```ts
import { api } from '/@/renderer/api';
import { queryKeys } from '/@/renderer/api/query-keys';
```

## Normalize / new endpoint

- Wire through the **controller**, not the feature component.
- Parse/validate with shared types; map with `ssNormalize` in `src/shared/api/...`.
- Keep domain types stable for features; backend quirks stay in normalize/controller.

## Local copy of the library

If the server has the `librarySync` extension (Gonic fork), `src/renderer/api/subsonic/library/` keeps a copy of its library in a web worker and answers requests from there. `ssApiClient` asks it first, with the same endpoint and parameters, and gets the same Subsonic response or `null`. `null` means the server has to answer.

- Controllers and features don't need to know about it. The normal request has to keep working for other servers.
- `library-answers.ts` lists the endpoints it answers. When you use a new parameter or response field of one of them, add it there too, or return `null` for it.
- Some answers only exist there, like what the songs of an album perform (`library-classical.ts`). The controller asks with `askLibrary`, and gets `null` on other servers. List such an endpoint in `LOCAL` of `local-library.ts`.
- The worker reports what changed, and `library-queries.ts` refreshes the queries. A new resource in `query-keys.ts` that comes from the library belongs in its list.

## Upstream OpenAPI (last resort)

Do **not** fetch these for ordinary API work. Prefer in-repo controllers, `src/shared/api/*-types.ts`, normalize, and existing call sites.

Fetch **only** when an endpoint, field, or auth detail is missing or contradictory in-repo and you cannot finish without the vendor contract:

| Backend                 | Schema                                                     |
| ----------------------- | ---------------------------------------------------------- |
| Subsonic / OpenSubsonic | https://opensubsonic.netlify.app/docs/openapi/openapi.json |

When you must open one: pull **only the path/operation/schema you need**, not the whole spec or folder into context. Then encode the result in our types/normalize/controller — do not leave features depending on the remote source.

## Don’t

- Bypass `api.controller` from feature UI.
- Put Subsonic response shapes in React components — normalize first.
- Hand-roll query key arrays when `query-keys.ts` already has a factory.
- Open upstream OpenAPI “just in case” or to explore — in-repo code first.
