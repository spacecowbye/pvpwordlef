// HTML for the login-code email, styled like the site: WORDLE tiles as the
// header, and the code as a row of solved (green) tiles.
//
// Light and dark:
//   - Inline styles are the light design, so every client gets something sane.
//   - Clients that support it (Apple Mail, iOS Mail, Outlook for Mac/iOS) switch to
//     the dark palette via @media (prefers-color-scheme: dark) below; Outlook.com
//     marks its dark mode with [data-ogsc]/[data-ogsb], so those get the same rules.
//   - Gmail ignores both and recolours the light version on its own. The tiles are
//     mid-tones with white text, which survive that recolouring.
//
// Email clients are fussy, so: tables for layout, bgcolor attributes as well as
// CSS (Outlook), system fonts (no web fonts in email). The digit tiles are inline
// spans with nothing between them, so copying the code gives "721720", not
// digits separated by tabs.

const LIGHT = {
    bg : "#f3f3f1",
    card : "#ffffff",
    border : "#e3e3e1",
    muted : "#6b6b6b",
    gray : "#787c7e",   // Wordle's light-mode "absent" grey
};
const DARK = {
    bg : "#000000",
    card : "#0b0b0b",
    border : "#262626",
    muted : "#8b8781",
    gray : "#3a3a3c",   // the site's grey
};
// the same in both modes: white text on these reads well on light and dark
const GREEN = "#538d4e";
const YELLOW = "#b59f3b";

const FONT = "'Helvetica Neue', Helvetica, Arial, sans-serif";

const tile = (char, color, size, fontSize, gap, cls = "") =>
    `<span class="${cls}" style="display:inline-block;width:${size}px;height:${size}px;line-height:${size}px;` +
    `margin:0 ${gap}px;background:${color};border-radius:4px;color:#ffffff;` +
    `font-family:${FONT};font-size:${fontSize}px;font-weight:700;text-align:center;">${char}</span>`;

// the home page's title tiles: grey, yellow, green, grey, yellow, green
const WORDLE = [["W", "gray"], ["O", "yellow"], ["R", "green"], ["D", "gray"], ["L", "yellow"], ["E", "green"]];
const tileColor = { gray : LIGHT.gray, yellow : YELLOW, green : GREEN };

// one set of dark rules, used for both the media query and Outlook.com's markers
const darkRules = (prefix = "") => `
    ${prefix}.e-bg     { background:${DARK.bg} !important; }
    ${prefix}.e-card   { background:${DARK.card} !important; border-color:${DARK.border} !important; }
    ${prefix}.e-muted  { color:${DARK.muted} !important; }
    ${prefix}.e-rule   { border-color:${DARK.border} !important; }
    ${prefix}.e-gray   { background:${DARK.gray} !important; }`;

export function loginCodeEmailHtml(code){
    const digits = String(code).replace(/\D/g, "");
    const header = WORDLE.map(([ch, c]) => tile(ch, tileColor[c], 26, 14, 2, c === "gray" ? "e-gray" : "")).join("");
    const codeTiles = [...digits].map(d => tile(d, GREEN, 44, 24, 3)).join("");

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>Your PvPWordle code</title>
<style>
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    @media (prefers-color-scheme: dark) {${darkRules()}
    }${darkRules("[data-ogsb] ")}${darkRules("[data-ogsc] ")}
</style>
</head>
<body class="e-bg" style="margin:0;padding:0;background:${LIGHT.bg};">
<!-- inbox preview text -->
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Your sign-in code is ${digits}. It works for 10 minutes.</div>
<table role="presentation" class="e-bg" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${LIGHT.bg}" style="background:${LIGHT.bg};">
<tr><td align="center" style="padding:32px 12px;">
  <table role="presentation" class="e-card" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${LIGHT.card}"
         style="max-width:440px;background:${LIGHT.card};border:1px solid ${LIGHT.border};border-radius:12px;">
    <tr><td align="center" style="padding:32px 20px 8px;">
      <!-- PvP as on the site's logo: green P, yellow v, green P -->
      <div style="font-family:${FONT};font-size:16px;font-weight:700;letter-spacing:1px;padding-bottom:10px;"><span style="color:${GREEN};">P</span><span style="color:${YELLOW};">v</span><span style="color:${GREEN};">P</span></div>
      <div>${header}</div>
    </td></tr>
    <tr><td align="center" style="padding:28px 20px 0;">
      <div class="e-muted" style="font-family:Menlo,Consolas,monospace;font-size:11px;letter-spacing:2px;color:${LIGHT.muted};text-transform:uppercase;">Your sign-in code</div>
    </td></tr>
    <tr><td align="center" style="padding:14px 8px 0;white-space:nowrap;">${codeTiles}</td></tr>
    <tr><td align="center" style="padding:18px 24px 0;">
      <div class="e-muted" style="font-family:${FONT};font-size:13px;line-height:1.5;color:${LIGHT.muted};">It works for 10 minutes.</div>
    </td></tr>
    <tr><td style="padding:28px 24px 0;"><div class="e-rule" style="border-top:1px solid ${LIGHT.border};font-size:0;line-height:0;">&nbsp;</div></td></tr>
    <tr><td align="center" style="padding:16px 24px 28px;">
      <div class="e-muted" style="font-family:${FONT};font-size:12px;line-height:1.6;color:${LIGHT.muted};">Didn't ask for this? Ignore this email: nobody can sign in without the code.</div>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}

export function loginCodeEmailText(code){
    return `Your PvPWordle sign-in code is ${code}\n\nIt works for 10 minutes. If you didn't ask for it, ignore this email: nobody can sign in without the code.`;
}
