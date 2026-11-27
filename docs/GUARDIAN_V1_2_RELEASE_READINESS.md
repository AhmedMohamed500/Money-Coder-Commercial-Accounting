# Guardian V1.2 release readiness

Date: 2026-11-28 (Africa/Cairo)

## Decision

**NO-GO for deployment.** The new local Next.js demo artifact is isolated and all local product gates pass, but the final Vercel function-output gate could not be completed on this Windows host. The latest existing `money-coder-demo` Preview was also inspected and still contains production pages and API functions from the pre-fix architecture. No deployment, push, merge, remote setting change, database change, or public release was performed.

## 1. Commit baseline

- Starting/accepted commit: `8c08c3ae1a6f656b2fc935d5e7598b5841ac513b`.
- Starting branch: `codex/guardian-financial-twin-v1-2`.
- Final implementation commit: recorded in the final handoff after the local commit is created. A Git commit cannot contain its own hash.
- A pre-existing working-tree change (`allowedDevOrigins: ["127.0.0.1"]` in `next.config.ts`) was preserved and is not part of the isolation change.

## 2. Modified files

- Build selection/configuration: `next.config.ts`, `package.json`, `tsconfig.json`, `.gitignore`, `.vercelignore`, `eslint.config.mjs`.
- Demo-only route conventions: `src/app/layout.demo.tsx`, `src/app/demo/layout.demo.tsx`, `src/app/demo/page.demo.tsx`, `src/proxy.demo.ts`, `src/app/demo/isolation.demo.css`.
- Build and verification: `scripts/build-demo.mjs`, `scripts/prepare-demo-deployment.mjs`, `scripts/verify-demo-artifact.mjs`, `scripts/verify-demo-only-env.mjs`, `scripts/test-demo-route-isolation.mjs`, `scripts/test-demo-e2e.mjs`.
- Git deployment guard: `vercel.json`.
- This report: `docs/GUARDIAN_V1_2_RELEASE_READINESS.md`.

Unrelated pre-existing untracked reports, screenshots, output directories, and historical artifacts were not modified or committed.

## 3. Build-time route isolation

When `DEMO_ONLY_DEPLOYMENT=1`, `next.config.ts` uses the installed Next.js 16.4.6 `pageExtensions` mechanism with only `demo.tsx` and `demo.ts`. Next therefore discovers only the demo-specific root layout, `/demo` layout/page, and deny-by-default Proxy. Ordinary `page.tsx`, `route.ts`, and `proxy.ts` production conventions remain in source but are not route entrypoints in the demo build.

The demo build also:

- writes to the dedicated `.next-demo` `distDir`;
- starts from a clean generated output directory;
- does not run `prisma generate`;
- blocks known database, authentication, mail, object-storage, Neon, n8n, and payment variables;
- substitutes sentinels before Next loads local `.env` files, preventing local production values from being consumed;
- uses local system fonts, removing the Google Fonts build-time network dependency;
- verifies the artifact after every build;
- keeps the demo-only Proxy as runtime defense in depth;
- preserves `InMemoryDemoAdapter` and all shared UI/domain modules;
- excludes mock contract server scripts from the clean deployment source.

`npm run prepare:demo-deploy` creates `.demo-deploy` from an allowlist of build essentials. It excludes `.env*`, Prisma, tests, contracts, mock servers, historical artifacts, generated output, and the production `.vercel` link. `vercel.demo.json` becomes that directory's `vercel.json`.

## 4. Source, artifact, and runtime evidence

These are separate properties:

| Layer | Evidence | Result |
| --- | --- | --- |
| Source | 33 route entry files remain: 21 production API handlers and 10 non-demo production pages, plus demo entries. | Production source preserved. |
| Local build artifact | `.next-demo/server/app-paths-manifest.json` contains only `/_global-error/page`, `/_not-found/page`, and `/demo/page`. Pages manifest contains only Next internal `/404` and `/500`. | Production routes physically absent. |
| Bundle/dependency scan | 82 text artifacts scanned; zero Prisma, AWS SDK, Nodemailer, mock-server, build-sentinel, or local credential-value hits. | Passed. |
| Runtime | `/demo` returned 200; `/` redirected to `/demo`; 10 page/API probes (including POST) returned non-cacheable 404. | Passed. |
| Browser network | Desktop/mobile acceptance observed no request to an external origin. | Passed. |

The generated evidence file reported 46 server files, zero marker hits, zero credential hits, and zero failures.

## 5. Existing Vercel artifact finding

Read-only inspection of the latest existing `money-coder-demo` Preview (`dpl_UjfmfWW9iRskH6DiQ5hgLuXJEGDs`) showed production output paths including authentication pages, dashboard, company/office pages, and production API functions. This is the old Proxy-only architecture and proves that HTTP 404 did not mean physical exclusion. These existing deployments must not be treated as release candidates.

## 6. GitHub auto-deployment risk

- `money-coder-demo`: not connected to Git; pushing this branch does not trigger it.
- `money-coder-commercial-accounting`: connected to `AhmedMohamed500/Money-Coder-Commercial-Accounting`, production branch `main`; before this change, pushing V1.2 would trigger a Preview in the production project.
- Other Vercel projects: the team project inventory showed no other project connected to this repository.
- Local safeguard prepared: `vercel.json` now sets `git.deploymentEnabled["codex/guardian-financial-twin-v1-2"]` to `false`, alongside V1 and V1.1. Vercel documents unspecified branches as enabled by default.

No push was performed, so the safeguard is local until an approved push occurs.

## 7. Exact Vercel targeting

Verified identity:

- CLI account: `ahmedmohamed500`.
- Team: `Ahmed Mohamed's projects`.
- Scope: `ahmed-mohameds-projects-c51bc2cc`.
- Demo project: `money-coder-demo`.
- Project ID: `prj_JBMieF7iqkhYK52dug2unb2a74oG`.
- Team/org ID written by the official link: `team_RnfmlwASYPEjCyyPL7RYrsUR`.
- Original production project ID: `prj_kX9nRJYdUi7p2qGaI4hcOHkTqGeZ`.

Official local linking was verified with:

```powershell
vercel link --yes --scope ahmed-mohameds-projects-c51bc2cc --project prj_JBMieF7iqkhYK52dug2unb2a74oG --cwd .demo-deploy
```

The resulting `.demo-deploy/.vercel/project.json` matched the exact demo project and team. Future deployment must rely on this clean-directory link, not the repository root's production link and not an assumed deploy-time selector.

## 8. Vercel settings, protection, aliases, and environment

- Remote demo framework/build settings are unset (`framework: null`, `buildCommand: null`); the clean source's `vercel.json` explicitly supplies Next.js, `npm ci`, `npm run build:demo`, and `DEMO_ONLY_DEPLOYMENT=1`.
- Read-only inspection of existing deployment build metadata confirmed Vercel honored `framework: nextjs`, `installCommand: npm ci`, and `buildCommand: npm run build:demo`.
- Protection: Vercel Authentication for **All Deployments**.
- Fork protection: enabled.
- Protection bypass: disabled, zero bypass exceptions.
- Environment inventory: only `DEMO_ONLY_DEPLOYMENT`, type Config, targeting Preview and Production. Preview was safely pulled and verified as exactly `1`. A separate Production-value pull was not authorized because it would download all Production values; therefore the exact Production value is not independently verified in this pass.
- Preview history: three Ready Preview deployments exist; generated deployment URLs were observed. No custom demo alias appeared in the current alias listing. The alias listing is paginated, so exhaustive historical alias absence is not asserted.

## 9. Test results

Passed:

- ESLint: passed with zero warnings/errors.
- TypeScript: passed.
- Vitest: 94 passed.
- Guardian HTTP contract suite: 17 passed.
- Demo-only production build: passed.
- Route manifest and bundle scan: passed.
- Route isolation HTTP probes: passed.
- Desktop browser E2E: 54 localized module visits passed.
- Mobile browser E2E: 54 localized module visits passed.
- Language modes: Arabic, English, and bilingual passed on desktop and mobile.
- No-network browser assertion: passed.
- No-secrets/forbidden-runtime scan: passed.

Skipped:

- Vitest: 24 tests across 3 integration files were skipped by their existing test conditions. No test was disabled by this work.

Failed:

- Product/test failures: none in the final local run.
- Vercel local function-output build: blocked before project build. Vercel CLI 68/67 native builder installation requires Windows symbolic-link permission and failed with `EPERM`; the JavaScript fallback could not reuse the native CLI's credential store. Consequently `.vercel/output` for the new source was not produced or inspected.

## 10. Remaining risks and required approvals

1. The final Vercel function bundle for the new source is not verified. Run the protected build gate on Linux/macOS or Windows with Developer Mode/symlink permission.
2. Existing demo deployments physically contain production routes. Keep them protected and do not promote or share them as release candidates.
3. The exact Production value of `DEMO_ONLY_DEPLOYMENT` needs a value-safe confirmation in the Vercel Dashboard or by an authorized operator.
4. The production-project branch auto-deploy guard does not take effect remotely until the approved commit is pushed.
5. No public alias/domain may be assigned; no protection exception or shareable bypass should be created without separate written approval.

Required approvals after the missing build gate passes:

- approval to push the branch safeguard and implementation;
- approval to create one protected Preview in `money-coder-demo`;
- approval for any reviewer access mechanism;
- separate approval for Production promotion, aliasing, or public access.

## 11. Protected release procedure (prepared, not executed)

1. On a symlink-capable clean machine, check out the approved commit and run `npm ci`.
2. Run the full local regression commands listed above.
3. Run `npm run prepare:demo-deploy`.
4. Link `.demo-deploy` with the exact `vercel link` command in section 7.
5. Run `vercel pull --yes --environment preview --scope ahmed-mohameds-projects-c51bc2cc` from `.demo-deploy`.
6. Run `vercel build --yes --environment preview --scope ahmed-mohameds-projects-c51bc2cc` from `.demo-deploy`.
7. Inspect `.vercel/output/config.json`, every function file list/bundle, browser asset, route mapping, dependency trace, and credential scan. Require only `/demo` plus Vercel/Next internal error assets; reject any production page, API, auth, Prisma, storage, SMTP, AWS, Neon, n8n, payment, or mock-server output.
8. Reconfirm All Deployments authentication, zero bypass exceptions, no custom/public alias, exact team/project IDs, and `DEMO_ONLY_DEPLOYMENT=1`.
9. Obtain explicit written deployment approval.
10. From the linked clean directory only, run `vercel deploy --prebuilt --scope ahmed-mohameds-projects-c51bc2cc`. Do not use the repository root or assign an alias.
11. Re-run protected HTTP, browser, network, manifest, function, and secret checks against the resulting Preview.

Stop if any identity, protection, environment, route, bundle, or network assertion differs.
