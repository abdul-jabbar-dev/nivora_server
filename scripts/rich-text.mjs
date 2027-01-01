// The old page's plain text as rich text.
const escape = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const bullet = /^(•|-)\s+/;
const isTitle = (line) => !bullet.test(line) && !line.includes('।');

export function toHtml(text) {
  return text.split(/\n\s*\n/).map((block) => {
    let lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    let html = '';
    // A short first line names the block; alone, only a very short one does.
    const limit = lines.length > 1 ? 60 : 30;
    if (lines.length && lines[0].length <= limit && isTitle(lines[0])) {
      html = `<h3>${escape(lines[0])}</h3>`;
      lines = lines.slice(1);
    }
    if (lines.length > 1 || bullet.test(lines[0] ?? '')) {
      return `${html}<ul>${lines.map((l) => `<li>${escape(l.replace(bullet, ''))}</li>`).join('')}</ul>`;
    }
    return lines.length ? `${html}<p>${escape(lines[0])}</p>` : html;
  }).join('');
}
