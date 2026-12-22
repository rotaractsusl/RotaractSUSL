export interface CloudflareEmailAddress {
  address: string;
  name?: string;
}

export class CloudflareEmailError extends Error {
  status: number;
  code?: number | string | null;

  constructor(message: string, status = 500, code?: number | string | null) {
    super(message);
    this.name = "CloudflareEmailError";
    this.status = status;
    this.code = code;
  }
}

export interface SendCloudflareEmailOptions {
  from?: string | CloudflareEmailAddress;
  to: string | CloudflareEmailAddress | Array<string | CloudflareEmailAddress>;
  replyTo?: string | CloudflareEmailAddress;
  subject: string;
  html: string;
  text?: string;
  headers?: Record<string, string>;
}

export interface SendCloudflareEmailResult {
  messageId: string | null;
  delivered: string[];
  queued: string[];
  permanentBounces: string[];
  suppressedRecipients: string[];
}

export function parseEmailAddress(
  input: string | CloudflareEmailAddress
): string | CloudflareEmailAddress {
  if (typeof input !== "string") {
    return input.name
      ? { address: input.address.trim(), name: input.name.trim() }
      : input.address.trim();
  }

  const trimmed = input.trim();
  const match = trimmed.match(/^(.+?)\s*<([^<>]+)>$/);
  if (match) {
    const name = match[1].trim().replace(/^["']|["']$/g, "");
    const address = match[2].trim();
    return name ? { address, name } : address;
  }

  return trimmed;
}

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function getCloudflareEmailConfig() {
  const accountId = (
    process.env.CLOUDFLARE_ACCOUNT_ID ||
    process.env.R2_ACCOUNT_ID ||
    ""
  ).trim();
  const apiToken = (process.env.CLOUDFLARE_EMAIL_API_TOKEN || "").trim();
  const defaultFrom = (
    process.env.CLOUDFLARE_EMAIL_FROM ||
    "Rotaract SUSL <noreply@rotaractsusl.org>"
  ).trim();

  const missing: string[] = [];
  if (!accountId) missing.push("CLOUDFLARE_ACCOUNT_ID");
  if (!apiToken) missing.push("CLOUDFLARE_EMAIL_API_TOKEN");

  if (missing.length > 0) {
    throw new CloudflareEmailError(
      `Cloudflare Email Sending is not configured. Missing environment variables: ${missing.join(", ")}`,
      503
    );
  }

  return { accountId, apiToken, defaultFrom };
}

export async function sendCloudflareEmail(
  options: SendCloudflareEmailOptions
): Promise<SendCloudflareEmailResult> {
  const { accountId, apiToken, defaultFrom } = getCloudflareEmailConfig();

  const from = parseEmailAddress(options.from || defaultFrom);
  const to = Array.isArray(options.to)
    ? options.to.map(parseEmailAddress)
    : [parseEmailAddress(options.to)];
  const replyTo = options.replyTo ? parseEmailAddress(options.replyTo) : undefined;
  const plainText = (options.text || htmlToPlainText(options.html) || options.subject).trim();

  const body: Record<string, unknown> = {
    from,
    to,
    subject: options.subject,
    html: options.html,
    text: plainText,
  };

  if (replyTo) {
    body.reply_to = replyTo;
  }
  if (options.headers) {
    body.headers = options.headers;
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/email/sending/send`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok || !payload?.success) {
    const firstError = Array.isArray(payload?.errors) ? payload.errors[0] : null;
    const message =
      firstError?.message ||
      `Cloudflare Email Sending failed (HTTP ${response.status})`;
    const status = [400, 401, 403, 409, 429, 500, 503].includes(response.status)
      ? response.status
      : 500;
    throw new CloudflareEmailError(message, status, firstError?.code ?? null);
  }

  const result = payload.result || {};
  return {
    messageId: result.message_id || null,
    delivered: Array.isArray(result.delivered) ? result.delivered : [],
    queued: Array.isArray(result.queued) ? result.queued : [],
    permanentBounces: Array.isArray(result.permanent_bounces)
      ? result.permanent_bounces
      : [],
    suppressedRecipients: Array.isArray(result.suppressed_recipients)
      ? result.suppressed_recipients
      : [],
  };
}
