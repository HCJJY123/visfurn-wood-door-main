// Painted width per tile, including cover and CSS zoom. Each pair is [mobile vw, desktop px].
// The same layout names are reused by indexes (span), cards (picture) and detail pages (a).
const grids = {
  span: {
    apartments: [[56,440],[54,430],[32,250]], arch: [[64,390],[39,240],[107,655]],
    arched: [[63,270],[50,215]], campus: [[42,335],[42,330]],
    education: [[51,215],[72,305],[77,325]], entry: [[67,285],[103,435]],
    estate: [[55,435],[52,420],[32,250]], foyer: [[55,435],[32,250],[48,385]],
    'health-store': [[66,420],[65,410],[35,230]], 'hospital-pair': [[49,390],[42,330]],
    hotel: [[41,170],[95,405],[68,290]], 'interior-store': [[65,545],[34,235],[87,735]],
    lineup: [[27,115],[27,115],[27,115]], 'lineup-pair': [[19,145],[18,140],[31,245]],
    oak: [[68,415],[34,210],[61,375]], passage: [[60,255],[50,215]],
    residential: [[67,285],[150,635]], resin: [[55,435],[32,250],[32,250]],
    'school-store': [[56,360],[75,490],[83,535]], suite: [[42,335],[99,815],[66,550]],
    surface: [[67,285],[31,130],[34,140]], swing: [[67,285],[112,475]],
    'wood-pair': [[42,335],[52,410]], 'wood-store': [[65,545],[35,225],[41,305]],
    'wpc-store': [[46,390],[46,390],[44,330],[98,755]],
  },
  picture: {
    clinic: [[54,320],[36,210],[36,210]], corridor: [[56,325],[32,190],[32,190]],
    duet: [[69,390],[43,255],[57,255]], folio: [[63,240],[57,215],[29,110]],
    hotel: [[44,170],[92,350],[73,280]], ivory: [[41,160],[46,175],[54,210]],
    lineup: [[25,95],[25,100],[24,95]], 'lineup-center': [[18,70],[41,160],[18,70]],
    'lineup-pair': [[21,80],[21,80],[35,135]], 'lineup-wide': [[18,70],[18,70],[41,160]],
    panorama: [[87,335],[58,220],[35,135]], portrait: [[54,315],[45,200],[50,265]],
    room: [[73,280],[71,275],[52,195]], school: [[60,355],[33,195],[35,205]],
    walnut: [[85,325],[102,390],[52,195]],
  },
  a: {
    clinic: [[51,330],[35,225],[35,225]], corridor: [[56,355],[32,200],[32,200]],
    duet: [[63,425],[36,260],[51,345]], folio: [[59,395],[53,355],[32,210]],
    hotel: [[47,305],[83,540],[79,515]], ivory: [[43,290],[48,320],[56,380]],
    lineup: [[24,160],[25,165],[24,165]], 'lineup-center': [[17,145],[39,330],[17,145]],
    'lineup-pair': [[20,130],[20,135],[33,215]], 'lineup-wide': [[18,125],[18,125],[42,295]],
    panorama: [[86,555],[57,370],[34,220]], portrait: [[53,445],[43,370],[55,460]],
    room: [[68,535],[74,500],[45,335]], school: [[59,385],[33,220],[34,230]],
    walnut: [[86,630],[99,725],[52,380]],
  },
};
const rules = {
  'vf-ed-latch':[156,690], 'vf-ed-jamb':[108,480], 'vf-ed-focus':[130,575],
  'vf-ed-timber':[89,400], 'vf-ed-moulding':[81,340], 'vf-ed-section':[90,375],
  'vf-region-grain':[90,980], 'vf-region-hinge':[55,790], 'vf-region-handles':[70,670],
  'vf-region-display-left':[80,780], 'vf-region-display-right':[80,780],
  'vf-region-trim':[75,720], 'vf-region-lever':[98,960], 'vf-region-arch':[78,740],
  'showcase-image':[124,780], 'contact-hero-slide':[92,1040], 'af-photo':[92,665],
  'ld-figure':[95,905], 'ld-hero-media':[95,620], 'editorial-hero-media':[92,665],
  'stage':[42,280], 'line':[25,96], 'thumb':[27,185],
};
function photoSizes(html) {
  let layout, tile;
  return html.replace(/<(?:div|span)\b[^>]*\bdata-(?:photo-)?layout="([\w-]+)"[^>]*>|<img\b[^>]*>/gi,(tag,next,pos)=>{
    if(next){ layout=next; tile=0; return tag; }
    if (!/\bsrc="\/(?:assets|images)\//.test(tag) || /logo|brand\/|\.svg|images\/hero\//i.test(tag)) return tag;
    const prefix = html.slice(Math.max(0,pos-480),pos);
    const parent = prefix.match(/<([a-z]+)\b[^>]*?\sclass="([^"]+)"[^>]*>\s*$/i);
    const classes = parent ? parent[2].split(/\s+/) : [];
    const aspect = Number(tag.match(/\swidth="(\d+)"/)?.[1]) / Number(tag.match(/\sheight="(\d+)"/)?.[1]) || 1;
    let fit = rules[classes.find(c=>Object.hasOwn(rules,c))];
    if(classes.includes('vf-tile')) fit=grids[parent[1]]?.[layout]?.[tile++];
    else if(classes.includes('vf-ed-tile') && !fit) {
      if(layout==='steel') fit=aspect>.65?[40,170]:[25,105];
      else if(layout==='tall'||layout==='slim') fit=tile++?[50,210]:[79,330];
      else {
        const w = Math.max(layout==='natural'||layout==='sheet'||layout==='profiles'?350:layout==='leaf'?266:210,Math.ceil(282*aspect));
        fit=[Math.ceil(w/3.9),Math.ceil(w*1.15)];
      }
    }
    else if(/<a\b[^>]*\bdata-view="\d+"[^>]*>\s*$/i.test(prefix)) fit=aspect>1.8?[28,100]:aspect>1.1?[22,82]:[16,60];
    else if(/project-system-scope__visual">\s*<picture>\s*$/i.test(prefix)) fit=[90,610];
    else if(/class="product-card-v2">\s*<picture>\s*$/i.test(prefix)) fit=[78,915];
    else if(/vf-rfq-reference">\s*<picture>\s*$/i.test(prefix)) fit=aspect<.55?[26,235]:/collection-s08/.test(tag)?[40,500]:[71,365];
    else if(/class="card-media">\s*<picture>\s*$/i.test(prefix)) fit=[90,445];
    else if(/\bsolution-backdrop\b/.test(tag)) fit=[110,625];
    else if(/black-lever-and-backplate/.test(tag)) fit=[132,710];
    else if(!fit && !/\ssizes=/.test(tag) && !/<picture[^>]*>\s*$/i.test(prefix)) fit=[100,595];
    if (!fit) return tag;
    const hint='(max-width: 850px) '+fit[0]+'vw, '+fit[1]+'px';
    return /\ssizes="[^"]*"/i.test(tag) ? tag.replace(/\ssizes="[^"]*"/i, ' sizes="'+hint+'"') : tag.replace(/^<img/i,'<img sizes="'+hint+'"');
  });
}
module.exports={photoSizes};
