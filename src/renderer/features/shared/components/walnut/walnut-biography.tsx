// Biographies and album notes arrive as HTML (Last.fm via Navidrome / Subsonic, plain overviews on
// Jellyfin). DOMParser never runs scripts, and textContent drops every tag, so this renders as plain
// text. Last.fm appends a "Read more on Last.fm" link and a licence line, which read as noise here.
// Inline Last.fm links (other artist names) keep their text. Breaks survive via pre-line.
export const plainBiography = (html?: null | string) => {
    if (!html) return '';
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('a[href*="last.fm"]').forEach((link) => {
        if (/read more|last\.fm/i.test(link.textContent ?? '')) link.remove();
    });
    doc.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    doc.querySelectorAll('p').forEach((p) => p.append('\n\n'));
    return (doc.body.textContent ?? '')
        .replace(/User-contributed text is available under[\s\S]*$/i, '')
        .replace(/[ \t]+/g, ' ')
        .replace(/\s*\n\s*\n\s*/g, '\n\n')
        .trim();
};
