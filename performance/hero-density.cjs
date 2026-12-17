const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const sharp = require('sharp');

const dir = '/assets/images/hero/';
// The two landscape photos cover a 680px-tall stage on larger screens.
// Account for the width clipped by object-fit, including on narrow phones.
const landscape = '(max-width: 760px) 1066px, (max-width: 1210px) 1210px, 100vw';
const photos = [
  ['visfurn-home-hero-showroom', '1672.webp'],
  ['visfurn-eco-wood-door-hero', '1672.webp'],
  ['visfurn-home-hero-mobile-walnut-panel-door', '640.jpg', true],
];

module.exports = async function enhanceHero(html, sourceRoot, outputRoot) {
  if (!html.includes('data-home-hero-carousel')) return html;
  await fs.mkdir(path.join(outputRoot, dir), { recursive: true });
  const sets = new Map();
  for (const [name, original, portrait] of photos) {
    const sizes = portrait ? '100vw' : landscape;
    const input = path.join(sourceRoot, dir, name + '-' + original);
    const formats = portrait ? ['avif', 'webp', 'jpg'] : ['avif', 'webp'];
    for (const width of portrait ? [1024, 1344] : [2440, 3200]) {
      // Always resample from the original, preserving framing and colour.
      const photo = sharp(input).resize({ width }).sharpen({ sigma: 1.1, m1: 0.5, m2: 1.7 });
      await Promise.all(formats.map(async format => {
        const encoder = format === 'avif' ? photo.clone().avif({ quality: 54, effort: 2 })
          : format === 'webp' ? photo.clone().webp({ quality: 84 }) : photo.clone().jpeg({ quality: 88 });
        const bytes = await encoder.toBuffer();
        const hash = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 12);
        const url = dir + name + '-' + hash + '-' + width + '.' + format;
        await fs.writeFile(path.join(outputRoot, url), bytes);
        const key = dir + name + '-640.' + format;
        if (!sets.has(key)) sets.set(key, { sizes, candidates: [] });
        sets.get(key).candidates.push(url + ' ' + width + 'w');
      }));
    }
  }
  // Match the preload to the first AVIF source; keep all media and type filters.
  return html.replace(/<(?:link|source)\b[^>]*>/gi, tag => {
    const key = tag.match(/\b(?:image)?srcset="([^" ]+)/)?.[1];
    const set = sets.get(key);
    if (!set) return tag;
    return tag.replace(/(\b(?:image)?sizes=)"[^"]*"/, `$1"${set.sizes}"`)
      .replace(/(\b(?:image)?srcset="[^"]*)"/, `$1, ${set.candidates.join(', ')}"`);
  });
};
