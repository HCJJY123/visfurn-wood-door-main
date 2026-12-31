'use strict';
// Run from repository root with node --test scripts/test-marketing-boundary.cjs.
// Execute only the first-party consent module. No network, browser or collector.
const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('assets/vf-permissions.js','utf8');
function visit(referrer, consent='yes', query='') {
  const appended = [], handlers = new Map(), saved = new Map([['vf_measurement_20261231_v1',consent]]);
  const facts = [];
  const element = tag => ({tag,style:{}, setAttribute(){},addEventListener(){},append(){},prepend(){}});
  const on = (event,f) => handlers.set(event, f);
  const document = {
    referrer,body:element('body'),head:{append(el){appended.push(el);facts.push(el.tag);}},
    documentElement:{lang:'en'},readyState:'complete',visibilityState:'visible',
    createElement:element,getElementById(){},querySelector:s=>s==='footer'?element('footer'):null,
    querySelectorAll:()=>[],addEventListener:on,
  };
  const window = {
    navigator:{},addEventListener:on,dispatchEvent(){},
    location:new URL('https://www.visfurn.com/contact'+query),
    localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)},sessionStorage:{getItem(){},removeItem(){}},
  };
  window.location.reload=()=>facts.push('reload');
  window.self=window.top=window;
  vm.runInNewContext(source,{window,document,URL,URLSearchParams,Event});
  return {window,appended,facts,revoke(){
    const layer=window.dataLayer;
    layer.push=(cmd)=>{facts.push(cmd[0]);return Array.prototype.push.call(layer,cmd);};
    saved.set('vf_measurement_20261231_v1','no');
    handlers.get('pageshow')({});
  }};
}
test('GA4/Ads gate rejects sensitive internal and cross-origin referrers for both grants',()=>{
  for (const consent of ['yes','yes-ads']) for (const referrer of [
    'https://www.visfurn.com/contact?gclid=click_token',
    'https://www.visfurn.com/contact?email=buyer%40invalid.example',
    'https://www.visfurn.com/contact?utm_source=outreach&utm_source=outreach',
    'https://www.visfurn.com/private-profile','https://external.invalid/company',
    'https://external.invalid/?q=private', 'https://user@external.invalid/',
    'http://external.invalid/','not a URL'
  ]) {
    const page=visit(referrer,consent);
    assert.equal(page.appended.length,0,referrer);
    assert.equal(page.window.vfConsent.allowed(),false,referrer);
  }
});
test('direct, origin-only and safe on-site campaigns remain measurable after opt-in',()=>{
  for (const referrer of ['', 'https://www.google.com/', 'https://www.visfurn.com/contact',
    'https://www.visfurn.com/contact?utm_source=outreach&utm_medium=email&utm_campaign=doors_2027']) {
    const page=visit(referrer);
    assert.equal(page.appended.length,1,referrer);
    assert.equal(page.window.vfConsent.allowed(),true);
    assert.equal(page.window.dataLayer[1][2].ad_storage,'denied');
  }
  assert.equal(visit('','yes','?gclid=sample_1').appended.length,0);
  assert.equal(visit('','yes-ads','?gclid=sample_1').appended.length,1);
});
test('withdrawal installs the local network policy before notifying tag scripts',()=>{
  const page=visit('','yes-ads');
  page.revoke();
  assert.deepEqual(page.facts,['script','meta','consent','reload']);
  assert.equal(page.window.vfConsent.allowed(),false);
  assert.equal(page.window['ga-disable-G-YQ5DML88Q0'],true);
  assert.equal(page.window['ga-disable-G-GWFSDTTMQL'],true);
  assert.equal(page.window.dataLayer.at(-1)[2].ad_storage,'denied');
});
