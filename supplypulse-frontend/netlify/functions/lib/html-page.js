/**
 * Minimal standalone HTML pages for public, no-login endpoints that people
 * reach from email links (alert-recipient-verify, email-unsubscribe).
 */

const { esc } = require("./email-layout");

/**
 * @param {number} statusCode
 * @param {string} title     escaped here
 * @param {string} bodyHtml  trusted HTML — build with p() and esc()
 */
function page(statusCode, title, bodyHtml) {
  return {
    statusCode,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer", // keep tokens out of Referer headers
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      // No scripts at all on these pages; inline styles only; the form may
      // only post back to this site.
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; " +
        "frame-ancestors 'none'; base-uri 'none'",
    },
    body: `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · SupplyPulse</title></head>
<body style="margin:0;background:#f8fafc;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
  <div style="max-width:440px;margin:64px auto;padding:0 16px">
    <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:32px;text-align:center">
      <p style="margin:0 0 8px;font-size:14px;font-weight:700;color:#2563eb">SupplyPulse</p>
      <h1 style="margin:0 0 12px;font-size:20px;color:#0f172a">${esc(title)}</h1>
      ${bodyHtml}
    </div>
  </div>
</body></html>`,
  };
}

/** Paragraph. `html` is trusted: escape user data before passing it in. */
function p(html) {
  return `<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#475569">${html}</p>`;
}

/** A form that POSTs hidden fields back to `action` — the second step for scanner-safe links. */
function postButton(action, fields, label) {
  const inputs = Object.entries(fields)
    .map(([name, value]) => `<input type="hidden" name="${esc(name)}" value="${esc(value)}">`)
    .join("");
  return `<form method="POST" action="${esc(action)}">${inputs}
    <button type="submit" style="background:#2563eb;color:#fff;border:0;border-radius:8px;padding:10px 20px;font-size:14px;font-weight:600;cursor:pointer">${esc(label)}</button>
  </form>`;
}

/** Read application/x-www-form-urlencoded POST fields (handles base64 bodies). */
function formParams(event) {
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body || "", "base64").toString("utf8")
    : event.body || "";
  return new URLSearchParams(raw);
}

module.exports = { page, p, postButton, formParams };
