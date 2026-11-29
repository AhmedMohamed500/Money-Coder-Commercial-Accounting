# Money Coder — isolated client preview

`npm run build:demo` at the repository root builds the local demo Next server. The prepared `.demo-deploy` source prerenders the Premium Landing Page at `/` and the interactive reports and Guardian tour at `/demo`. The landing page uses preview links and the same design components and typography as the live app. The artifact contains prerendered HTML, React payloads, fonts and allowlisted images. It has zero Vercel Functions and ships without a middleware runtime or `node_modules`.

## Local preparation and verification

Use a clean checkout of the reviewed SHA with no production environment files or credentials. The root `.vercel` link may belong to the commercial accounting project. The preparation script does not copy it.

```powershell
$env:DEMO_ONLY_DEPLOYMENT = '1'
npm run prepare:demo-deploy
Push-Location .demo-deploy
npm ci
npm run build:demo
npm run package:demo:preview
Pop-Location
npm run test:preview:demo -- .demo-deploy/.vercel/output
```

`vercel.demo.json` becomes the prepared project's `vercel.json`. The packaging command validates the Next route manifests and writes `.vercel/output/config.json` and `static/` in Build Output API v3 format. The verifier compares the packaged routing configuration, checks each file, prints separate SHA-256 digests for routes and static assets, and tests `/`, `/demo` and rejected routes using the packaged output. It runs the guided journey, demo regression and report browser suites directly from the artifact. Set `PREVIEW_INVENTORY_JSON` to save the file inventory and digests. Use `DEMO_E2E_TIMEZONE=UTC` and `DEMO_E2E_TIMEZONE=Africa/Cairo` to check the existing demo regression in both timezones. [Next.js static exports](https://nextjs.org/docs/app/guides/static-exports) · [Vercel Build Output API](https://vercel.com/docs/build-output-api/configuration)

## Protected preview acceptance after explicit approval

1. Confirm the existing team `ahmed-mohameds-projects-c51bc2cc`, team ID `team_RnfmlwASYPEjCyyPL7RYrsUR`, project name `money-coder-demo` and project ID `prj_JBMieF7iqkhYK52dug2unb2a74oG`. Use the isolated directory. Keep the commercial accounting project and its root Vercel link out of this procedure.
2. Confirm Vercel Authentication for All Deployments. Review aliases, protection exceptions, bypasses, share links, Preview environment variable names, build settings and Git-triggered deployments. The only application setting required for build is `DEMO_ONLY_DEPLOYMENT=1`. The static artifact needs no runtime credentials. Vercel enforces access protection. The `noindex` header only controls search indexing.
3. After separate approval to publish, use the verified prepared artifact with `vercel deploy --prebuilt` in the exact authorized demo project. Review the CLI target and stop on any mismatch. Skip Production promotion and domain assignment.
4. Check every generated URL signed out and then with authorized access. Signed-out requests must require Vercel Authentication. Authorized reviewers must be able to open `/`, follow the tour into `/demo`, and return to the landing page. Verify that system routes stay absent and Guardian runs locally in the browser.

Local artifact checks do not establish cloud routing or project protection. Keep the hosted preview release gate open until authenticated staging verification passes.
