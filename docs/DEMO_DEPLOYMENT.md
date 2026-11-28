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

`vercel.demo.json` becomes the prepared project's `vercel.json`. The packaging command writes the documented Build Output API v3 format and uses those same route rules. `out` carries the static export. Packaging creates `.vercel/output/config.json` and `static/`. The verifier checks for unexpected files and known runtime/credential markers, exercises root redirect, `/demo`, forbidden methods and routes, and runs the browser suite against the files and routing configuration. Copy `.vercel/output` to an independent folder to repeat verification without serving any files from the checkout. [Next.js static exports](https://nextjs.org/docs/app/guides/static-exports) · [Vercel Build Output API](https://vercel.com/docs/build-output-api/configuration)

## Protected preview acceptance after explicit approval

1. Confirm the existing team `ahmed-mohameds-projects-c51bc2cc`, project name `money-coder-demo` and ID `prj_JBMieF7iqkhYK52dug2unb2a74oG`. Use the isolated directory. Keep the commercial accounting project and its root Vercel link out of this procedure.
2. Confirm Vercel Authentication for All Deployments. Review all aliases, access exceptions, share links and inherited environment variables. The only application setting required for build is `DEMO_ONLY_DEPLOYMENT=1`. The static artifact needs no runtime credentials. `noindex` is a search engine directive. Access protection is enforced by the verified Vercel project.
3. After separate approval to publish, use the verified prepared artifact with `vercel deploy --prebuilt` in the exact authorized demo project. Review the CLI target and stop on any mismatch. Skip Production promotion and domain assignment.
4. Check every generated URL signed out and then with authorized access. The former must require Vercel Authentication. The latter must serve `/demo`, keep system routes absent, and run Guardian without outbound service requests. Re-run these checks before sharing a link with a reviewer.

Local artifact checks do not establish cloud routing or project protection. Keep the hosted preview release gate open until authenticated staging verification passes.
