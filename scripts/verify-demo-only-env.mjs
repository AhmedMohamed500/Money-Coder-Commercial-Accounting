const forbidden = [
  "DATABASE_URL", "DIRECT_URL", "AUTH_SECRET", "NEXTAUTH_SECRET", "SESSION_SECRET",
  "SMTP_HOST", "SMTP_USER", "SMTP_PASS", "SMTP_PASSWORD", "RESEND_API_KEY",
  "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN",
  "AWS_ENDPOINT_URL_S3", "S3_BUCKET", "S3_ENDPOINT", "NEON_API_KEY", "N8N_API_KEY",
  "N8N_WEBHOOK_URL", "N8N_WEBHOOK_SECRET",
  "PRIVATE_STORAGE_BUCKET", "PRIVATE_STORAGE_ACCESS",
  "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET",
  "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY", "AI_GATEWAY_API_KEY",
];

if (process.env.DEMO_ONLY_DEPLOYMENT !== "1") {
  throw new Error("Demo build refused: set DEMO_ONLY_DEPLOYMENT=1 in the separate demo project.");
}

const present = forbidden.flatMap(name => [name, "NEXT_PUBLIC_" + name])
  .filter(name => typeof process.env[name] === "string" && process.env[name].trim() !== "");
if (present.length) {
  throw new Error(`Demo build refused: production-capable environment variables are present (${present.join(", ")}). Remove them from the demo project.`);
}

console.log("Demo-only environment verified: no denied production credentials detected.");

export { forbidden };
