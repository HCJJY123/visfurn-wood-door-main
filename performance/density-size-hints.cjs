// Add responsive source hints before optimizeHtml() builds srcset and preloads.
// The full painted photo, not the fragment visible in a tile, determines density.
function photoSizes(html) {
  const sizes = (vw, px) => '(max-width: 850px) '+vw+'vw, '+px+'px';
  const rules = {
    'vf-ed-latch':[160,700], 'vf-ed-jamb':[110,495], 'vf-ed-focus':[132,590],
    'vf-ed-timber':[90,405], 'vf-ed-moulding':[84,350], 'vf-ed-section':[92,385],
    'vf-focus-grain':[103,740], 'vf-focus-hinge':[81,525], 'vf-focus-groove':[65,485],
    'vf-panel-lock':[109,750], 'vf-lever':[152,650], 'vf-macro':[98,765],
    'vf-sidelight':[105,450], 'vf-woodwork':[114,490], 'vf-finishing':[67,530],
    'vf-window':[74,475], 'vf-kickplate':[78,505],
    'vf-region-grain':[90,980], 'vf-region-hinge':[55,796], 'vf-region-handles':[70,670],
    'vf-region-display-left':[80,780], 'vf-region-display-right':[80,780],
    'vf-region-trim':[75,720], 'vf-region-lever':[98,960], 'vf-region-arch':[78,740],
    'showcase-image':[124,790], 'contact-hero-slide':[92,1050], 'af-photo':[92,670],
    'ld-figure':[95,910], 'ld-hero-media':[95,625],
  };
  return html.replace(/<img\b[^>]*>/gi,(tag,pos)=>{
    const prefix = html.slice(Math.max(0,pos-480),pos);
    const parent = prefix.match(/<([a-z]+)\b[^>]*?\sclass="([^"]+)"[^>]*>\s*$/i);
    const classes = parent ? parent[2].split(/\s+/) : [];
    const match = classes.find(cls=>Object.hasOwn(rules,cls));
    const is = c=>classes.includes(c);
    let hint = match && sizes(...rules[match]);
    if (is('vf-ed-tile') && !hint) {
      const aspect = Number(tag.match(/\swidth="(\d+)"/)?.[1]) / Number(tag.match(/\sheight="(\d+)"/)?.[1]);
      hint = aspect > 1.4 ? sizes(150,620) : aspect>1.26 ? sizes(103,440) : sizes(92,410);
    }
    if (is('vf-tile') && !hint) {
      if (parent[1]==='a') hint=sizes(87,645);
      else if (parent[1]==='picture') hint=sizes(90,400);
      else if (/\b46vw, 220px/.test(tag)) hint=sizes(67,340);
    }
    if (/class="product-card-v2">\s*<picture>\s*$/i.test(prefix)) hint=sizes(90,915);
    if (/<a\b[^>]*\bdata-view="\d+"[^>]*>\s*$/i.test(prefix) && !is('vf-tile')) hint='110px';
    if (is('thumb')) hint='150px';
    if (!hint) return tag;
    return /\ssizes="[^"]*"/i.test(tag) ? tag.replace(/\ssizes="[^"]*"/i, ' sizes="'+hint+'"') : tag.replace(/^<img/i,'<img sizes="'+hint+'"');
  });
}
module.exports={photoSizes};
