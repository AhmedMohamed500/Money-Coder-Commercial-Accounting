import { afterEach, describe, expect, it, vi } from "vitest";
import nodemailer from "nodemailer";
import { sendTransactionalEmail } from "@/lib/email";

vi.mock("nodemailer", () => ({
  default: { createTransport: vi.fn(() => ({ sendMail: vi.fn().mockResolvedValue(undefined) })) },
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("transactional SMTP transport", () => {
  it.each([
    { host: "smtp.acceptance.test", port: "587", secure: false, requireTLS: true },
    { host: "smtp.acceptance.test", port: "465", secure: true, requireTLS: false },
    { host: "127.0.0.1", port: "2525", secure: false, requireTLS: false },
    { host: "::1", port: "2525", secure: false, requireTLS: false },
  ])("uses the expected TLS policy for $host:$port", async ({ host, port, secure, requireTLS }) => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SMTP_HOST", host);
    vi.stubEnv("SMTP_PORT", port);
    vi.stubEnv("SMTP_USER", "synthetic-user");
    vi.stubEnv("SMTP_PASSWORD", "synthetic-password");
    vi.stubEnv("EMAIL_FROM", "system@acceptance.test");

    await sendTransactionalEmail({ to: "recipient@acceptance.test", subject: "Synthetic", text: "Acceptance check", html: "<p>Acceptance check</p>" });

    expect(nodemailer.createTransport).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ host, port: Number(port), secure, requireTLS }));
  });
});
