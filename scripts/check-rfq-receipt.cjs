// Execute the real submit handlers against an isolated mock transport and deterministic timers.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('assets/main.js','utf8');
const track = source.slice(source.indexOf('const isQaInquiry'),source.indexOf("document.addEventListener('visfurn:product-action'"));
const main = source.slice(source.indexOf('if (quoteForm) {'), source.indexOf("document.querySelectorAll('.faq-question')"));
const inline = source.slice(source.indexOf("const confirmedIdsKey = 'vf_confirmed_quote_submission_ids'",source.indexOf('// Phase A conversion')),source.lastIndexOf('})();'));
function harness(embedded, {allow=true, mode='', response={ok:true}, redirected=false, qa=false}={}) {
  const handlers={}, events=[], timers=[], redirects=[];
  const stats={calls:0,resets:0};
  const attempt={value:''};
  const status={dataset:{}, querySelector:()=>null, querySelectorAll:()=>[]};
  const pathname = embedded ? '/products/wpc-doors' : '/contact';
  const form={
    action:'mock://rfq', reportValidity:()=>true,
    addEventListener(k,f){handlers[k]=f;},
    querySelector(s){return s.includes('submission_attempt_id') ? attempt : null;},
    reset(){stats.resets++;attempt.value='';}
  };
  const window={
    location:{pathname,origin:'https://www.visfurn.com',search:qa?'?vf_qa=1':'',replace:url=>redirects.push(url)},
    crypto:{randomUUID:()=> 'attempt-'+stats.calls},
    vfConsent:{allowed:()=>allow},
    dataLayer:mode==='missing'?undefined:{push(event){
      if(mode==='throw')throw Error('tag manager unavailable');
      events.push(event);
      if(mode==='sync') event.eventCallback?.();
    }},
    setTimeout(fn,ms){timers.push({fn,ms});}
  };
  const env={
    window, pathname, URL, URLSearchParams, isHome:false, pageTitle:'Doors',productSlug:'test',contentCluster:'test',
    document:{querySelector:()=>status,documentElement:{dataset:{},lang:'en'}},
    quoteForm:form, inlineForm:form, inlineStatus:status, inlineAttemptField:attempt, inlineWaLink:null,
    inlineSubmit:{setAttribute(){},removeAttribute(){}}, attachLeadValidation(){}, validateLeadContact(){},
    getSessionStorage:()=>null, getMarketTrackingParameters:()=>null, parseLeadContact:()=>({}),
    FormData:class {get(){return '';} entries(){return [];}}, addContactToFormData:f=>f,
    fetch:async url=>{assert.equal(url,'mock://rfq');stats.calls++;return {
      status:200,ok:true,redirected,json:async()=>{if(response==='invalid')throw Error('not JSON');return response;}
    };}
  };
  vm.runInNewContext(track+(embedded?inline:main),env);
  return {stats,status,attempt,redirects,events,submit:()=>handlers.submit({preventDefault(){}}),
    tick(ms){for(const t of timers) if(t.ms<=ms&&!t.done){t.done=true;t.fn();}},
    successes:()=>events.filter(e=>e.event==='form_submit_success')};
}
async function run(){
  for(const embedded of [false,true]){
    for(const opts of [{allow:false},{mode:'throw'},{mode:'missing'},...(!embedded?[{qa:true}]:[])]){
      const h=harness(embedded,opts);await h.submit();h.tick(0);assert.equal(h.redirects.length,1);
      assert.equal(h.successes().length,0);h.tick(2000);assert.equal(h.redirects.length,1);
      assert.equal(h.redirects[0],'https://www.visfurn.com/quote-request-success'+(opts.qa?'?vf_qa=1':''));
    }
    for(const mode of ['sync','callback','timeout','changed']){
      const h=harness(embedded,{mode});await h.submit();await h.submit();
      assert.equal(h.stats.calls,1);assert.equal(h.successes().length,1);
      const event=h.successes()[0];assert.equal(event.eventTimeout,750);assert.equal(typeof event.eventCallback,'function');
      assert.ok(!('submission_attempt_id' in event));assert.ok(!('destination_country' in event));
      h.tick(749);assert.equal(h.redirects.length,Number(mode==='sync'));
      if(mode==='changed')h.attempt.value='fresh';
      if(mode==='callback')event.eventCallback();
      assert.equal(h.redirects.length,Number(mode==='sync'||mode==='callback'));
      h.tick(750);event.eventCallback();event.eventCallback();h.tick(2000);
      assert.equal(h.redirects.length,Number(mode!=='changed'));
    }
    const next=harness(embedded,{response:{next:'/thanks'},allow:false});
    await next.submit();next.tick(0);
    assert.deepEqual(next.redirects,['https://www.visfurn.com/quote-request-success']);
    for(const bad of [{response:{}},{response:{ok:true,errors:[]}},{response:{ok:'false',next:'/thanks'}},{response:{next:123}},{response:{next:' '}},{response:{ok:true,resubmitKey:'challenge'}},
                      {response:{ok:true,error:'Rejected'}},{response:{next:'/thanks',errors:[{message:'Rejected'}]}},
                      {response:{next:'/thanks',ok:false}},{response:{ok:false}},{response:{success:false}},{response:{errors:[{message:'Rejected'}]}},
                      {response:{error:'invalid'}},{response:'invalid'},{response:null},{redirected:true}]){
      const h=harness(embedded,bad);await h.submit();h.tick(2000);
      assert.equal(h.status.dataset.state,'error');assert.equal(h.stats.resets,0);assert.equal(h.successes().length,0);
      assert.equal(h.events.filter(e=>e.event==='form_submit_error').length,1);assert.equal(h.redirects.length,0);
    }
  }
  console.log('PASS: contact + inline consent, callback, blocked tags, timeout, late/duplicate callback, stale attempt, invalid 2xx and QA. Mock only.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
