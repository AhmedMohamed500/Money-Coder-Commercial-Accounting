# Guardian demo — isolated Vercel preview

`npm run build:demo` in the repository continues to build the local Next server. The prepared `.demo-deploy` source builds the same client-side Guardian experience using Next.js static export. The Preview artifact contains prerendered HTML, React payloads and browser assets. It has no Vercel Functions, no middleware runtime and no `node_modules` at runtime. This removes the dependency on the incomplete Next.js function bundle found in the previous Preview preflight.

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

`vercel.demo.json` becomes the prepared project's `vercel.json`. The packaging command writes the documented Build Output API v3 format and uses those same route rules. `out` carries the static export. Packaging creates `.vercel/output/config.json` and `static/`. The verifier compares the packaged routes against the reviewed configuration and prints separate SHA-256 digests for the routing file and static files. It checks unexpected files and runtime or credential markers, exercises the root redirect, `/demo` and rejected routes, and runs browser acceptance directly from the artifact. Copy `.vercel/output` to an independent folder and run the verifier with `DEMO_E2E_TIMEZONE=UTC` and `DEMO_E2E_TIMEZONE=Africa/Cairo` to check timezone-independent hydration. [Next.js static exports](https://nextjs.org/docs/app/guides/static-exports) · [Vercel Build Output API](https://vercel.com/docs/build-output-api/configuration)

## Protected preview acceptance after explicit approval

1. Confirm the existing team `ahmed-mohameds-projects-c51bc2cc`, project name `money-coder-demo` and ID `prj_JBMieF7iqkhYK52dug2unb2a74oG`. Use the isolated directory. Keep the commercial accounting project and its root Vercel link out of this procedure.
2. Confirm Vercel Authentication for All Deployments. Review all aliases, access exceptions, share links and inherited environment variables. The only application setting required for build is `DEMO_ONLY_DEPLOYMENT=1`. The static artifact needs no runtime credentials. `noindex` is a search engine directive. Access protection is enforced by the verified Vercel project.
3. After separate approval to publish, use the verified prepared artifact with `vercel deploy --prebuilt` in the exact authorized demo project. Review the CLI target and stop on any mismatch. Skip Production promotion and domain assignment.
4. Check every generated URL signed out and then with authorized access. The former must require Vercel Authentication. The latter must serve `/demo`, keep system routes absent, and run Guardian without outbound service requests. Re-run these checks before sharing a link with a reviewer.

Local artifact checks do not establish cloud routing or project protection. Keep the hosted preview release gate open until authenticated staging verification passes.
