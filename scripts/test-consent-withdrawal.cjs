'use strict';
// Run from the site root. No HTTP, tag scripts, real storage or browser profile.
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('assets/vf-permissions.js','utf8');
const key='vf_measurement_20261231_v1', veto=key+'_blocked';
function profile(value='yes-ads-replay') {
  const saved=new Map(value?[[key,value]]:[]), peers=new Set(), flags={};
  let cookie='';
  const localStorage={
    getItem(k){return saved.get(k)??null;},
    setItem(k,v){
      if(flags.frozen)throw Error('read only');
      if(flags.quota && k.startsWith(key+'_probe_') && saved.get(key)?.startsWith('yes')) throw Error('full');
      if(!flags.silent)saved.set(k,v);
    },
    removeItem(k){
      if(flags.frozen || flags.noDelete)throw Error('read only');
      if(!flags.silent)saved.delete(k);
    }
  };
  class Channel {
    constructor(name){assert.equal(name,key);peers.add(this);}
    postMessage(value){
      assert.equal(value,'block');
      for(const peer of peers) if(peer!==this)peer.onmessage({data:value});
    }
  }
  function page({path='/products/wpc-doors',referrer='',lang='en',debug=false}={}) {
    const nodes=[],handlers={},session=new Map(),log=[];
    function on(name,fn){handlers[name]=fn;}
    function el(tag){
      const node={tag,style:{},attrs:{},addEventListener(e,f){this[e]=f;},
        setAttribute(k,v){this.attrs[k]=v;},append(){},prepend(){},
        querySelectorAll(){return nodes.filter(n=>['button','input'].includes(n.tag));}};
      nodes.push(node);
      return node;
    }
    const document={referrer,readyState:'complete',visibilityState:'visible',documentElement:{lang},
      createElement:el,getElementById(){},querySelector(){},querySelectorAll:()=>[],addEventListener:on,
      head:{append(n){log.push(n.tag);}},body:el('body'),
      get cookie(){if(flags.noCookieRead)throw Error('inaccessible');return debug?'gtm_debug=1':cookie;},
      set cookie(v){
        if(flags.noCookies)throw Error('cookies disabled');
        if(flags.ignoreCookie)return;
        assert.match(v,/^__Host-vf_measurement_blocked=(?:1)?; Path=\/; Max-Age=\d+; Secure; SameSite=Lax$/);
        cookie=v.includes('Max-Age=0;')?'':v.split(';')[0];
      }};
    const window={location:new URL(path,'https://www.visfurn.com'),navigator:{},
      get localStorage(){if(flags.noAccess)throw Error('inaccessible');return localStorage;},
      sessionStorage:{getItem:k=>session.get(k)??null,setItem:(k,v)=>session.set(k,v),
        removeItem(k){if(flags.noSessionDelete && k===veto)throw Error('unavailable');session.delete(k);}},
      setInterval(cb){handlers.tick=cb;return 7;},
      clearInterval(id){assert.equal(id,7);delete handlers.tick;},
      addEventListener:on,dispatchEvent(){},BroadcastChannel:flags.noChannel?undefined:Channel,
      clarity(cmd){log.push(cmd);},dataLayer:[]};
    window.self=window.top=window;
    window.location.reload=()=>log.push('reload');
    vm.runInNewContext(source,{window,document,URL,URLSearchParams,Event});
    const buttons=nodes.filter(n=>n.tag==='button'),checks=nodes.filter(n=>n.tag==='input');
    return {window,log,session,handlers,checks,buttons,warning:nodes.find(n=>n.attrs.role==='alert'),
      allow:()=>buttons[1].click(),deny:()=>buttons[0].click(),
      running:()=>window.vfConsent.allowed(),replay:()=>window.vfConsent.extra('replay'),
      events:name=>window.dataLayer.filter(x=>x.event===name).length};
  }
  return {page,flags,saved,cookie:()=>cookie};
}

test('fresh and declined visits never load GTM or create a fallback cookie',()=>{
  const p=profile(null),a=p.page();assert.deepEqual(a.log,[]);a.deny();
  assert.equal(p.saved.get(key),'no');assert.deepEqual(p.page().log,[]);assert.equal(p.cookie(),'');
});
test('separate replay opt-in, one loader, one event, and normal withdrawal',()=>{
  const p=profile(null),a=p.page();
  a.checks[1].checked=true;a.allow();a.handlers.pageshow();a.handlers.visibilitychange();
  assert.equal(a.replay(),true);assert.equal(a.window.vfConsent.ads(),false);
  assert.equal(a.events('vf_clarity_opt_in'),1);assert.deepEqual(a.log,['script']);
  a.deny();assert.equal(a.events('vf_clarity_opt_out'),1);
  assert.deepEqual(a.log,['script','meta','consentv2','stop','reload']);
  assert.equal(a.running(),false);assert.equal(p.cookie(),'');assert.deepEqual(p.page().log,[]);
});
for(const mode of ['frozen','silent','noDelete','noAccess','noCookieRead']){
  test('a stale grant cannot start when storage fails: '+mode,()=>{
    const p=profile();p.flags[mode]=true;const a=p.page();
    assert.equal(a.replay(),false);assert.deepEqual(a.log,[]);
    assert.equal(a.warning.hidden,false);
  });
}
test('failed withdrawal stops open peers, a new tab and a new session after storage recovers',()=>{
  const p=profile(),a=p.page(),b=p.page();
  assert.ok(a.replay()&&b.replay());p.flags.frozen=true;a.deny();
  for(const tab of [a,b]){
    assert.deepEqual(tab.log,['script','meta','consentv2','stop','reload']);
    assert.ok(!tab.running()&&!tab.replay());assert.equal(tab.warning.hidden,false);
    assert.ok(tab.checks.every(n=>!n.checked));
  }
  assert.equal(p.saved.get(key),'yes-ads-replay');assert.ok(p.cookie());
  assert.deepEqual(p.page().log,[]);p.flags.frozen=false;const c=p.page();
  assert.deepEqual(c.log,[]);c.allow();assert.equal(c.running(),true);assert.equal(c.replay(),false);
  assert.equal(p.saved.get(key),'yes');assert.equal(p.cookie(),'');
});
test('without broadcast a restored page and a new tab still honor a failed withdrawal',()=>{
  const p=profile();p.flags.noChannel=true;const a=p.page(),b=p.page();
  p.flags.frozen=true;a.deny();p.flags.frozen=false;b.handlers.pageshow({persisted:true});
  assert.ok(!b.replay());assert.ok(b.log.includes('stop'));assert.deepEqual(p.page().log,[]);
});
test('no persistent writes: block peers and reject a frozen grant on the next visit',()=>{
  const p=profile(),a=p.page(),b=p.page();p.flags.frozen=p.flags.noCookies=true;a.deny();
  assert.equal(p.cookie(),'');assert.ok(!a.running()&&!b.running());assert.deepEqual(p.page().log,[]);
});
test('a failed session cleanup cannot leave behind new permission',()=>{
  const p=profile(null),a=p.page();p.flags.noSessionDelete=true;p.flags.noDelete=true;
  a.checks[1].checked=true;a.allow();
  assert.ok(!p.saved.has(key));assert.deepEqual(a.log,[]);assert.deepEqual(p.page().log,[]);
});
test('refusal cookie that cannot be removed prevents reactivation',()=>{
  const p=profile(),a=p.page();p.flags.frozen=true;a.deny();
  p.flags.frozen=false;p.flags.ignoreCookie=true;
  const b=p.page();b.checks[1].checked=true;b.allow();assert.deepEqual(b.log,[]);
  assert.deepEqual(p.page().log,[]);assert.ok(p.cookie());
});
test('a cancelled reload cannot leave the old selections checked or restart replay',()=>{
  const p=profile(),a=p.page();a.handlers.input({target:{form:{}},isTrusted:true});
  a.checks[1].checked=false;a.allow();
  let protectedDraft=false;a.handlers.beforeunload({preventDefault(){protectedDraft=true;}});
  assert.equal(protectedDraft,true);assert.equal(a.checks[1].checked,false);
  a.handlers.pageshow({persisted:true});assert.equal(a.replay(),false);
  const b=p.page();assert.equal(b.running(),true);assert.equal(b.replay(),false);
});
test('external storage denial and repeated restore notifications stop only once',()=>{
  const p=profile(),a=p.page();p.saved.set(key,'no');
  a.handlers.storage({key});a.handlers.pageshow();a.handlers.visibilitychange();
  assert.equal(a.events('vf_clarity_opt_out'),1);assert.equal(a.running(),false);assert.deepEqual(a.log,['script','meta','consentv2','stop','reload']);
});

test('grant exhausting quota rolls back before GTM starts, including the next visit',()=>{
  const p=profile(null),a=p.page();p.flags.quota=true;
  a.checks[1].checked=true;a.allow();assert.equal(a.warning.hidden,false);
  assert.deepEqual(a.log,[]);assert.ok(!p.saved.has(key));p.flags.quota=false;
  assert.deepEqual(p.page().log,[]);
});
test('visible peer with no channel checks for refusal and stops the timer',()=>{
  const p=profile();p.flags.noChannel=true;const a=p.page(),b=p.page();
  b.handlers.tick();assert.ok(b.replay());p.flags.frozen=true;a.deny();
  b.handlers.tick();assert.ok(!b.running());assert.equal(b.handlers.tick,undefined);
  assert.equal(b.events('vf_clarity_opt_out'),1);
});
test('after a cancelled reload, the customer can still withdraw all remaining permissions',()=>{
  const p=profile(),a=p.page();a.checks[1].checked=false;a.allow();
  assert.equal(p.saved.get(key),'yes-ads');assert.ok(!a.buttons[0].disabled);
  a.deny();assert.equal(p.saved.get(key),'no');assert.deepEqual(p.page().log,[]);
  assert.equal(a.events('vf_clarity_opt_out'),1);assert.ok(a.checks.every(n=>!n.checked));
});

test('measurement, replay and ad storage cannot grant company identification',()=>{
  for(const value of [null,'no','yes','yes-ads','yes-replay','yes-ads-replay']){
    const a=profile(value).page();
    assert.equal(a.checks[2].checked,false);
    assert.equal(a.events('vf_b2b_opt_in'),0);
  }
});
test('separate permission is optional and dispatched once for each reviewed language',()=>{
  for(const lang of ['en','ar','fr','es','pt','ru','mn']){
    const a=profile(null).page({lang});
    a.checks.at(-1).checked=true;
    a.allow();a.handlers.pageshow();a.handlers.visibilitychange();
    assert.equal(a.events('vf_b2b_opt_in'),1);
    assert.equal(a.window.vfConsent.extra('company'),true);
    assert.equal(a.window.vfConsent.ads(),false);
    assert.equal(a.replay(),false);
  }
});
test('company guard excludes private pages, sensitive referrers, click identifiers and QA',()=>{
  const p=profile('yes-ads-company');
  for(const path of ['/contact','/contact.html','/privacy','/quote-request-success','/thank-you',
    '/products/wpc-doors#quote-form','/products/wpc-doors?gclid=sample','/products/wpc-doors?debug=1',
    'https://www.renoflor.cc/']){
    assert.equal(p.page({path}).events('vf_b2b_opt_in'),0);
  }
  assert.equal(p.page({referrer:'https://www.visfurn.com/contact'}).events('vf_b2b_opt_in'),0);
  assert.equal(p.page({debug:true}).events('vf_b2b_opt_in'),0);
  assert.equal(p.page({path:'/products/wpc-doors?utm_source=google&utm_medium=cpc'}).events('vf_b2b_opt_in'),1);
});
test('inline RFQ stops the vendor before input without reading answers or reloading',()=>{
  const a=profile('yes-replay-company').page();
  let stops=0;
  a.window.ldfdr={optOut(){stops++;}};
  const target={form:{},get value(){throw Error('unexpected field access');}};
  a.handlers.focusin({target});a.handlers.input({target});a.handlers.submit({target});
  a.handlers.pageshow();
  assert.equal(stops,1);
  assert.equal(a.events('vf_b2b_opt_in'),1);
  assert.equal(a.events('vf_b2b_opt_out'),1);
  assert.equal(a.window.vfConsent.extra('company'),false);
  assert.equal(a.replay(),true);
  assert.deepEqual(a.log,['script']);
});
test('late tag and cross-tab revocation are independently denied',()=>{
  const p=profile('yes-company'), a=p.page(), b=p.page();
  let stops=0;
  b.window.ldfdr={optOut(){stops++;}};
  a.deny();b.handlers.storage({key});
  for(const tab of [a,b]){
    assert.equal(tab.window.vfConsent.extra('company'),false);
    assert.equal(tab.events('vf_b2b_opt_out'),1);
    assert.ok(tab.log.includes('reload'));
  }
  assert.equal(stops,1);
});
