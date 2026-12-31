'use strict';
// Unit-test the first-party handler only. open() records arguments in memory.
// No browser, WhatsApp transport, GTM script, or web requests.
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('assets/whatsapp-inquiry-20261112.js','utf8');
const phone='https://wa.me/8618830278977';
function harness(href=phone+'?text='+encodeURIComponent('Hello VISFURN, I would like a quote.\n\nDoor type / application: WPC\nQuantity (sets): \nDestination country / port: \n\n--- Attribution ---\nSource: inline_rfq_whatsapp')) {
  const fields={country:'Test-country',quantity:'440 sets',requirements:'Test-project-326',buyer_contact:'never@buyer.invalid'};
  const events={},calls=[],writes=[];
  const local={querySelector:s=>({value:fields[s.match(/name="([^"]+)"/)?.[1]]||''})};
  class Element {
    get href(){return href;}
    set href(url){writes.push(url);href=url;}
    closest(sel){return sel==='a'?this:sel.startsWith('form,')?local:null;}
    dataset={ctaPlacement:'inline_rfq_whatsapp'};
  }
  const anchor=new Element();
  const document={title:'WPC | VISFURN',documentElement:{dataset:{}},
    querySelectorAll:()=>[anchor],querySelector:()=>null,addEventListener:(name,f)=>{events[name]=f;}};
  const window={open:(...args)=>{calls.push(args);return null;}};
  const location=new URL('https://www.visfurn.com/products/wpc-doors?gclid=secret');
  vm.runInNewContext(source,{window,document,location,Element,URL});
  function fire(type='click',init={}){
    const e={type,target:anchor,isTrusted:true,cancelable:true,defaultPrevented:false,
      button:type==='auxclick'?1:0,preventDefault(){this.defaultPrevented=true;},...init};
    events[type]?.(e);
    return e.defaultPrevented;
  }
  return {anchor,fields,writes,calls,fire};
}
test('inline handler never copies typed answers into the WhatsApp hyperlink',()=>{
  const main=fs.readFileSync('assets/main.js','utf8');
  assert.doesNotMatch(main,/inlineWaLink\.href\s*=|syncInlineWaHref/);
  const p=harness();
  p.fire('focusin');p.fire('pointerdown');
  assert.equal(p.calls.length,0);
  assert.equal(p.anchor.href,phone);
  assert.ok(p.writes.every(url=>url===phone));
});
test('only the intended WhatsApp action gets the fresh draft, never a contact or click ID',()=>{
  for (const type of ['click','auxclick']) {
    const p=harness();
    p.fields.requirements='project@site.invalid 代号 302';
    assert.equal(p.fire(type),true);
    assert.equal(p.calls.length,1);
    const [url,target,options]=p.calls[0];
    const out=new URL(url);
    assert.equal(out.origin+out.pathname,phone);
    assert.equal(target,'_blank');
    assert.equal(options,'noopener,noreferrer');
    const text=out.searchParams.get('text');
    for (const key of ['country','quantity','requirements']) assert.ok(text.includes(p.fields[key]),key);
    assert.doesNotMatch(text,/gclid|secret|never@buyer/);
    assert.ok(p.writes.every(url=>url===phone));
    assert.equal(p.anchor.href,phone);
  }
});
test('an unrelated URL, cancelled event, untrusted activation or context menu cannot open WhatsApp',()=>{
  for (const other of ['https://wa.me/012','https://wa.me.evil.invalid/8618830278977','https://example.invalid/']) {
    const p=harness(other);
    assert.equal(p.fire(),false);assert.equal(p.calls.length,0);assert.equal(p.anchor.href,other);
  }
  const p=harness();
  p.fire('click',{isTrusted:false});p.fire('click',{defaultPrevented:true});
  p.fire('click',{cancelable:false});p.fire('auxclick',{button:2});
  assert.equal(p.calls.length,0);
});
