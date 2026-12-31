export type VerificationDelivery = "resend" | "console" | "skipped";

export async function sendVerificationEmail(
  to: string,
  username: string,
  token: string,
  origin?: string,
): Promise<{ delivered: VerificationDelivery; url: string }> {
  const base = (
    process.env.APP_ORIGIN ||
    (origin && /^https?:\/\//i.test(origin) ? origin : "") ||
    "http://localhost:5173"
  ).replace(/\/+$/, "");
  const url = `${base}/?verifyToken=${encodeURIComponent(token)}`;

  const apiKey = process.env.RESEND_API_KEY;
  if (apiKey) {
    const from = process.env.EMAIL_FROM || "Gravel Day <noreply@gravelday.app>";
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: "Verify your Gravel Day email",
        text: `Hi ${username},\n\nVerify your email by opening this link (valid for 24 hours):\n${url}\n\nOr paste this verification code in Account settings:\n${token}\n`,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      throw new Error(`Email delivery failed (${res.status})`);
    }
    return { delivered: "resend", url };
  }

  if (process.env.NODE_ENV !== "test") {
    console.log(
      `[auth] Verify email for ${username} <${to}>: ${url} (token: ${token})`,
    );
    return { delivered: "console", url };
  }

  return { delivered: "skipped", url };
}
