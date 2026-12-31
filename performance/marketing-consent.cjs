'use strict';
// Applies to the final static output only. Untouched source HTML is not a deployment artifact.
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const digest = text => createHash('sha256').update(text).digest('hex').slice(0,20);
const version = digest(fs.readFileSync(path.join(__dirname,'../assets/vf-permissions.js')));
const controlled = new Set([
  '13b7a69ad17946dfc6ef','185363e1a20b18ab1456','6c34b7bc81d1d86df32d','00d435087a8b6c8561bc',
  'ac9d81b04fcacb46f228','ab24b2ee7554f28eab16','528e25495f95745235c8','6cc2b9f228320ae91802',
]);
function withPermissions(html) {
  if (/^\s*google-site-verification:\s*google[a-zA-Z0-9]+\.html\s*$/.test(html)) return html;
  if (!/<head>/i.test(html) || !/<body\b/i.test(html) || /vf-permissions\.js|data-vf-legacy/.test(html)) {
    throw Error('Unexpected VISFURN document or duplicate transform');
  }
  let boot=0, fallback=0, legacy=0;
  const result = html.replace(/<(script|noscript)\b[^>]*>[\s\S]*?<\/\1>/ig, (tag,kind) => {
    if (tag.includes('GTM-')) {
      if (!tag.includes('GTM-PD963ZR7') || !controlled.has(digest(tag.replace(/\s+/g,'')))) {
        throw Error('Review unexpected or foreign GTM markup');
      }
      if (kind.toLowerCase()==='script') boot++; else fallback++;
      return '';
    }
    if (tag.includes('G-GWFSDTTMQL')) {
      if (!/^<script (?:async="" )?src="https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=G-GWFSDTTMQL"><\/script>$/.test(tag) &&
          tag.replace(/\s+/g,'') !== "<script>window.dataLayer=window.dataLayer||[];functiongtag(){dataLayer.push(arguments);}gtag('js',newDate());gtag('config','G-GWFSDTTMQL');</script>") throw Error('Unexpected direct GA4 snippet');
      legacy++;
      // Keep the old snippet inert pending destination and duplication review. Never replay it.
      return '<template data-vf-legacy>'+tag+'</template>';
    }
    return tag;
  });
  const active = result.replace(/<template data-vf-legacy>[\s\S]*?<\/template>/g,'');
  if (boot>1 || fallback>1 || (legacy!==0 && legacy!==2) ||
      /GTM-|googletagmanager\.com|gtag\s*\(|clarity\.ms\/tag|lftracker|leadfeeder\.com|dealfront\.com/i.test(active)) {
    throw Error('Unexpected tracking markup or duplicate loader');
  }
  const tag = '<script src="/assets/vf-permissions.js?v='+version+'"></script>';
  return result.replace(/<head>/i, head=>head+tag);
}
module.exports = { withPermissions };
