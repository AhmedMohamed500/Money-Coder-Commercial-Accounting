# Money Coder Public Accounting Sandbox V1

The local branch is `codex/public-accounting-sandbox-v1`, based on approved Landing Page V3 commit `b32a547a8acaf610f61f3792ec4f3cb5efb68fe2`. The sandbox builds from its own application root and shares the existing pure accounting validation and report calculations. The protected demo and Real Client Pilot have separate builds.

## Local preview

From the sandbox worktree with the repository dependencies installed:

```powershell
npm run build:public-trial
npm run serve:public-trial
```

Open [the landing page](http://127.0.0.1:4174/) or [the accounting workspace](http://127.0.0.1:4174/trial) in a browser. Use the quick sample or create a fictional company. The trial keeps data in IndexedDB for this browser profile and origin. Export reports before clearing site data if you want to retain a copy of the reported numbers. CSV and PDF are report exports. There is no restore or automatic backup facility.

```powershell
npm run typecheck
npm run lint
npm test
npm run test:public-trial
```

Browser checks run against the built files and response headers on a loopback server. On Windows the script looks for Chrome and then Edge. Set `PUBLIC_TRIAL_CHROME` to the executable path if needed. Generated evidence is in `test-artifacts/public-trial`, including desktop and mobile screenshots, the financial position print PDF, the browser results, and an artifact inventory with file sizes and SHA-256 hashes. The deployment directory is `test-artifacts/public-trial/deployment` and the verified Build Output API payload is under `.vercel/output`. The app routes are `/` and `/trial`. HTML pages, compiled frontend assets and two bundled fictional SVG documents are the only artifact contents.

## Public redeployment after explicit approval

1. Sign in using `vercel login` if needed. Verify the Vercel team `ahmed-mohameds-projects-c51bc2cc` and sandbox project `money-coder-public-trial` (`prj_4I50HNWTCHERiJpDRVg1gAvGHLfR`). The verified release uses the team's existing Hobby plan. For a new standalone sandbox, first confirm the requested name is available in the intended team, then use `vercel project create <NAME> --scope <TEAM_SLUG>`. [Vercel project CLI](https://vercel.com/docs/cli/project)
2. In the new project's settings, confirm there is no Git repository connection, no environment variables or integrations, and no aliases inherited from the protected demo or the original application. Use the new project's default Vercel public domain. Check Deployment Protection for that project only. If it would protect the public production domain, configure public access there within the release approval. [Vercel deployment protection](https://vercel.com/docs/deployment-protection)
3. Rebuild and rerun the local checks from the accepted commit. Copy only the verified payload into a temporary directory outside the Git worktree. Link that directory and verify the project and team IDs. If linking creates a temporary OIDC environment file, remove it from the staging directory before deploying. [Vercel link CLI](https://vercel.com/docs/cli/link) · [Vercel CLI project selection](https://vercel.com/docs/cli/global-options)
4. After confirming the target, deploy prebuilt to the production environment of **the new sandbox project**. This environment is used only to publish the new sandbox's public default domain. [Vercel prebuilt deployment](https://vercel.com/docs/cli/deploy)

```powershell
$SandboxTeamSlug = "ahmed-mohameds-projects-c51bc2cc"
$SandboxTeamId = "team_RnfmlwASYPEjCyyPL7RYrsUR"
$SandboxProjectId = "prj_4I50HNWTCHERiJpDRVg1gAvGHLfR"
$SandboxDeployDir = Join-Path ([IO.Path]::GetTempPath()) ("money-coder-public-trial-" + [Guid]::NewGuid().ToString("N"))
$null = New-Item -ItemType Directory -Path (Join-Path $SandboxDeployDir ".vercel") -Force
Copy-Item -LiteralPath (Resolve-Path "test-artifacts/public-trial/deployment/.vercel/output").Path -Destination (Join-Path $SandboxDeployDir ".vercel/output") -Recurse
vercel link --yes --project $SandboxProjectId --scope $SandboxTeamSlug --cwd $SandboxDeployDir
if ($LASTEXITCODE) { throw "Sandbox link failed." }
$SandboxLink = Get-Content -LiteralPath (Join-Path $SandboxDeployDir ".vercel/project.json") -Raw | ConvertFrom-Json
if ($SandboxLink.projectId -ne $SandboxProjectId -or $SandboxLink.orgId -ne $SandboxTeamId -or $SandboxLink.projectName -ne "money-coder-public-trial") {
  throw "Wrong sandbox project or team."
}
$SandboxGeneratedEnv = Join-Path $SandboxDeployDir ".env.local"
if (Test-Path -LiteralPath $SandboxGeneratedEnv) { Remove-Item -LiteralPath $SandboxGeneratedEnv }
vercel deploy --prebuilt --prod --project $SandboxProjectId --scope $SandboxTeamSlug --cwd $SandboxDeployDir
```

5. From a new signed-out browser profile, check that the **new project's public domain** returns HTTP 200 for `/` and `/trial` without a login or bypass parameter. Check the production API paths and `/demo` return 404, and verify the delivered CSP includes `connect-src 'none'`. Create and post one synthetic entry, reload, and confirm the deployment ID and domains are attached only to the new project. Stop and report the mismatch if these observations differ.

See the [release report](public-accounting-sandbox-release.md) for the deployed URL and verification results.
