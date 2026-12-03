function appUrl() {
  const raw =
    process.env.APP_URL ||
    process.env.URL || // set by Netlify in deployed contexts
    process.env.NEXT_PUBLIC_SITE_URL ||
    "http://localhost:8888";
  return raw.trim().replace(/\/+$/, "");
}

/** Escape HTML entities. Run every user/external string through this. */
function esc(str) {
  if (str == null) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Body paragraph. `html` is trusted: escape user data before passing it in. */
function paragraph(html) {
  return `<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#475569">${html}</p>`;
}

/** Primary call-to-action button. */
function button(href, label) {
  return (
    `<a href="${esc(href)}" style="display:inline-block;background:#2563eb;color:#ffffff;` +
    `text-decoration:none;font-weight:600;font-size:14px;padding:10px 20px;border-radius:8px">` +
    `${esc(label)}</a>`
  );
}

/**
 * Wrap body content in the SupplyPulse email shell.
 *
 * @param {{ title: string, bodyHtml: string, preheader?: string, footerHtml?: string }} opts
 *   `title` and `preheader` are escaped here. `bodyHtml` and `footerHtml` are
 *   trusted HTML: build them with esc()/paragraph()/button().
 * @returns {string}
 */
function renderLayout({ title, bodyHtml, preheader = "", footerHtml = "" }) {
  const base = appUrl();
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${esc(title)}</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc">
  <span style="display:none!important;visibility:hidden;opacity:0;height:0;width:0;overflow:hidden">${esc(preheader)}</span>
  <div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;padding:32px 16px">
    <div style="max-width:520px;margin:0 auto">
      <p style="margin:0 0 16px;font-size:14px;font-weight:700;color:#2563eb">SupplyPulse</p>
      <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:32px">
        <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#0f172a">${esc(title)}</h1>
        ${bodyHtml}
      </div>
      <div style="margin-top:16px;font-size:12px;line-height:1.6;color:#94a3b8">
        ${footerHtml}
        <p style="margin:8px 0 0">SupplyPulse · Supplier risk intelligence ·
          <a href="${esc(base)}" style="color:#94a3b8">${esc(base.replace(/^https?:\/\//, ""))}</a>
        </p>
        <p style="margin:4px 0 0">Scores are AI-generated indicators, not advice ·
          <a href="${esc(base)}/terms" style="color:#94a3b8">Terms</a> ·
          <a href="${esc(base)}/privacy" style="color:#94a3b8">Privacy</a>
        </p>
      </div>
    </div>
  </div>
</body>
</html>`;
}

module.exports = { appUrl, esc, paragraph, button, renderLayout };