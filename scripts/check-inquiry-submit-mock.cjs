const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const script = fs.readFileSync('assets/main.js','utf8');
const fragment = script.slice(script.indexOf('const isQaInquiry'), script.indexOf('const track')) + script.slice(script.indexOf('const parseLeadContact'), script.indexOf('const quoteForm = document.querySelector', script.indexOf('const parseLeadContact'))) + script.slice(script.indexOf('if (quoteForm) {'), script.indexOf("document.querySelectorAll('.faq-question')"));
async function run() {
 const handlers={}, events=[], stored=new Map(), fields={submission_attempt_id:{value:''}, country:{value:'United Arab Emirates'},product_page:{value:'/products/wpc-doors/waterproof-wpc-interior-door'}};
 let valid=false, requests=0, fail=true, engineering=false, resolveFetch;
 const status={dataset:{},textContent:'',innerHTML:''}, button={setAttribute(){},removeAttribute(){}};
 const form={action:'https://formspree.io/f/xoeadjwv',querySelector(s){if(s==='button[type="submit"]')return button;if(s==='[data-file-name]')return null;if(s==='.rfq-more-details')return {open:engineering};const name=s.match(/name="([^"]+)"/);return name ? fields[name[1]] : null;},addEventListener(k,f){handlers[k]=f;},reportValidity(){return valid;},reset(){}};
 const sandbox={quoteForm:form,document:{querySelector:()=>status,documentElement:{lang:'en'}},window:{location:{pathname:'/contact',origin:'https://www.visfurn.com'},crypto:{randomUUID:()=> 'mock-attempt-1'},setTimeout(){}},getSessionStorage:()=>({getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v)}),track:(event,params)=>events.push({event,...params}),getMarketTrackingParameters:()=>null,FormData:class {},URL,fetch:async()=>{requests++;await new Promise(r=>resolveFetch=r);return {ok:!fail,status:fail?500:200,json:async()=> fail?{errors:[{message:'Mock error'}]}:{ok:true}};}};
 vm.runInNewContext(fragment,sandbox);
 const submit=()=>handlers.submit({preventDefault(){}});
 await submit();assert.equal(requests,0);
 handlers.focusin();handlers.focusin();assert.equal(events.filter(e=>e.event==='form_start').length,1);
 valid=true;let pending=submit();await submit();assert.equal(requests,1);resolveFetch();await pending;
 assert.equal(status.dataset.state,'error');assert.equal(events.filter(e=>e.event==='form_submit_success').length,0);
 assert.equal(events.find(e=>e.event==='form_submit_error').inquiry_path,'initial_inquiry');
 fail=false;engineering=true;pending=submit();resolveFetch();await pending;
 assert.equal(status.dataset.state,'success');assert.equal(events.filter(e=>e.event==='form_submit_success').length,1);
 assert.equal(events.find(e=>e.event==='form_submit_success').inquiry_path,'engineering_details');
 await submit();assert.equal(requests,2,'Confirmed attempt not resubmitted');
 assert.equal(events.find(e=>e.event==='form_submit_success').product_page,fields.product_page.value);

 // Test 2: Empty drawing file -> MUST send application/json without file field
 const calls2 = [], handlers2 = {};
 const status2 = {dataset:{}, textContent:'', innerHTML:''};
 const fields2 = {submission_attempt_id:{value:''}, country:{value:'US'}, product_page:{value:'/products/wpc-doors'}};
 const form2 = {
   action:'https://formspree.io/f/xoeadjwv',
   querySelector(s){
     if(s==='button[type="submit"]') return button;
     if(s==='input[type="file"]') return {files:[{name:'', size:0}]};
     const m = s.match(/name="([^"]+)"/); return m ? fields2[m[1]] : null;
   },
   addEventListener(k,f){handlers2[k]=f;}, reportValidity(){return true;}, reset(){}
 };
 class MockFormData {
   entries(){ return [['name','Alex'],['_replyto','alex@example.com'],['drawing',{name:'',size:0}]]; }
 }
 let timeouts2 = 0;
 const sb2 = {
   quoteForm:form2, document:{querySelector:()=>status2, documentElement:{lang:'en'}},
   window:{location:{pathname:'/contact',origin:'https://www.visfurn.com'}, crypto:{randomUUID:()=> 'mock-json-1'}, setTimeout(){ timeouts2++; }},
   getSessionStorage:()=>({getItem:()=>null, setItem(){}}), track(){}, getMarketTrackingParameters:()=>null,
   FormData:MockFormData, URL,
   fetch:async(url, opts)=>{ calls2.push({url, opts}); return {ok:true, status:200, json:async()=>({ok:true})}; }
 };
 vm.runInNewContext(fragment, sb2);
 await handlers2.submit({preventDefault(){}});
 assert.equal(calls2.length, 1);
 assert.equal(calls2[0].opts.headers['Content-Type'], 'application/json');
 const bodyObj = JSON.parse(calls2[0].opts.body);
 assert.equal(bodyObj._replyto, 'alex@example.com');
 assert.equal('drawing' in bodyObj, false, 'Empty drawing file must be stripped from JSON payload');
 assert.ok(timeouts2 > 0);

 // Test 3 (B01): All retryable attachment rejection codes (400/402/403/413/415) -> JSON fallback succeeds -> NO auto-redirect, persistent notice
 for (const code of [400, 402, 403, 413, 415]) {
   const calls = [], handlersC = {}, eventsC = [], storedC = new Map();
   const statusC = {dataset:{}, textContent:'', innerHTML:''};
   const fieldsC = {submission_attempt_id:{value:''}, country:{value:'US'}, product_page:{value:'/products/wpc-doors'}};
   let timeoutsC = 0;
   const formC = {
     action:'https://formspree.io/f/xoeadjwv',
     querySelector(s){
       if(s==='button[type="submit"]') return button;
       if(s==='input[type="file"]') return {files:[{name:'door-schedule.pdf', size:42000}]};
       const m = s.match(/name="([^"]+)"/); return m ? fieldsC[m[1]] : null;
     },
     addEventListener(k,f){handlersC[k]=f;}, reportValidity(){return true;}, reset(){}
   };
   const sbC = {
     quoteForm:formC, document:{querySelector:()=>statusC, documentElement:{lang:'en'}},
     window:{location:{pathname:'/contact',origin:'https://www.visfurn.com'}, crypto:{randomUUID:()=> `mock-fb-${code}`}, setTimeout(){ timeoutsC++; }},
     getSessionStorage:()=>({getItem:k=>storedC.get(k), setItem:(k,v)=>storedC.set(k,v)}),
     track:(e,p)=>eventsC.push({event:e,...p}), getMarketTrackingParameters:()=>null,
     FormData:MockFormData, URL,
     fetch:async(url, opts)=>{
       calls.push({url, opts});
       if (calls.length === 1) return {ok:false, status:code, json:async()=>({errors:[{message:`Rejected ${code}`}]})};
       return {ok:true, status:200, json:async()=>({ok:true})};
     }
   };
   vm.runInNewContext(fragment, sbC);
   await handlersC.submit({preventDefault(){}});
   assert.equal(calls.length, 2, `HTTP ${code} must fall back to JSON`);
   assert.equal(calls[1].opts.headers['Content-Type'], 'application/json');
   assert.equal(statusC.dataset.state, 'partial-success');
   assert.equal(timeoutsC, 0, `HTTP ${code} fallback must NOT schedule auto-redirect`);
   assert.match(statusC.innerHTML, /door-schedule\.pdf/);
   assert.match(statusC.innerHTML, /mailto:rose@visfurn\.com/);
   assert.match(statusC.innerHTML, /data-vf-quote-new-inquiry="true"/, 'Partial-success notice must include Start a new inquiry trigger');
   assert.equal(eventsC.find(e=>e.event==='form_submit_success')?.attachment_fallback, true);
   // Duplicate submit while partial-success notice is visible MUST NOT overwrite attachment notice!
   const savedNoticeHtml = statusC.innerHTML;
   await handlersC.submit({preventDefault(){}});
   assert.equal(calls.length, 2, `HTTP ${code} confirmed partial-success must block duplicate submit`);
   assert.equal(statusC.dataset.state, 'partial-success', 'Duplicate submit must NOT overwrite partial-success state');
   assert.equal(statusC.innerHTML, savedNoticeHtml, 'Duplicate submit must NOT clobber attachment notice HTML');
 }

 // Test 4 (B01 CG fix): Attachment 403 -> JSON fallback 500 -> MUST report final 500 error (NOT stale 403) AND preserve inputs/file (reset NOT called)
 const calls4 = [], handlers4 = {}, events4 = [];
 const status4 = {dataset:{}, textContent:'', innerHTML:''};
 const fields4 = {submission_attempt_id:{value:''}, country:{value:'DE'}, product_page:{value:'/contact'}};
 let btnDisabled4 = false, resetCalled4 = false;
 const button4 = {setAttribute(k){if(k==='disabled')btnDisabled4=true;}, removeAttribute(k){if(k==='disabled')btnDisabled4=false;}};
 const form4 = {
   action:'https://formspree.io/f/xoeadjwv',
   querySelector(s){
     if(s==='button[type="submit"]') return button4;
     if(s==='input[type="file"]') return {files:[{name:'spec.pdf', size:12000}]};
     const m = s.match(/name="([^"]+)"/); return m ? fields4[m[1]] : null;
   },
   addEventListener(k,f){handlers4[k]=f;}, reportValidity(){return true;}, reset(){ resetCalled4 = true; }
 };
 const sb4 = {
   quoteForm:form4, document:{querySelector:()=>status4, documentElement:{lang:'en'}},
   window:{location:{pathname:'/contact',origin:'https://www.visfurn.com'}, crypto:{randomUUID:()=> 'mock-fail-4'}, setTimeout(){}},
   getSessionStorage:()=>({getItem:()=>null, setItem(){}}),
   track:(e,p)=>events4.push({event:e,...p}), getMarketTrackingParameters:()=>null,
   FormData:MockFormData, URL,
   fetch:async(url, opts)=>{
     calls4.push({url, opts});
     return calls4.length === 1
       ? {ok:false, status:403, json:async()=>({errors:[{message:'File blocked 403'}]})}
       : {ok:false, status:500, json:async()=>({errors:[{message:'Downstream server busy 500'}]})};
   }
 };
 vm.runInNewContext(fragment, sb4);
 await handlers4.submit({preventDefault(){}});
 assert.equal(calls4.length, 2);
 assert.equal(status4.dataset.state, 'error');
 assert.match(status4.textContent, /Downstream server busy 500/, 'B01: Must surface final fallback 500 error, not stale 403');
 assert.doesNotMatch(status4.textContent, /File blocked 403/, 'B01: Stale 403 error must not overwrite final 500 error');
 assert.equal(resetCalled4, false, 'B01: Failed submission must preserve user inputs and file');
 assert.equal(btnDisabled4, false);
 assert.equal(events4.filter(e=>e.event==='form_submit_error').length, 1);

 // Test 5 (B01): HTTP 429 rate limit -> surfaces clear rate-limit error without duplicate fallback request, preserves inputs
 const calls5 = [], handlers5 = {};
 const status5 = {dataset:{}, textContent:'', innerHTML:''};
 const fields5 = {submission_attempt_id:{value:''}, country:{value:'AE'}, product_page:{value:'/contact'}};
 let resetCalled5 = false;
 const form5 = {
   action:'https://formspree.io/f/xoeadjwv',
   querySelector(s){
     if(s==='button[type="submit"]') return button;
     if(s==='input[type="file"]') return {files:[{name:'spec.pdf', size:5000}]};
     const m = s.match(/name="([^"]+)"/); return m ? fields5[m[1]] : null;
   },
   addEventListener(k,f){handlers5[k]=f;}, reportValidity(){return true;}, reset(){ resetCalled5 = true; }
 };
 const sb5 = {
   quoteForm:form5, document:{querySelector:()=>status5, documentElement:{lang:'en'}},
   window:{location:{pathname:'/contact',origin:'https://www.visfurn.com'}, crypto:{randomUUID:()=> 'mock-429'}, setTimeout(){}},
   getSessionStorage:()=>({getItem:()=>null, setItem(){}}), track(){}, getMarketTrackingParameters:()=>null,
   FormData:MockFormData, URL,
   fetch:async(url, opts)=>{ calls5.push({url, opts}); return {ok:false, status:429, json:async()=>({})}; }
 };
 vm.runInNewContext(fragment, sb5);
 await handlers5.submit({preventDefault(){}});
 assert.equal(calls5.length, 1, '429 must not trigger attachment fallback retry');
 assert.equal(status5.dataset.state, 'error');
 assert.match(status5.textContent, /Too many requests/i);
 assert.equal(resetCalled5, false);

 // Test 6 (B02 CG fix): Blocked sessionStorage (throws SecurityError) -> in-memory confirmed-ID lock STILL prevents duplicate submission
 let calls6 = 0;
 const handlers6 = {};
 const status6 = {dataset:{}, textContent:'', innerHTML:''};
 const fields6 = {submission_attempt_id:{value:''}, country:{value:'SA'}, product_page:{value:'/contact'}};
 const form6 = {
   action:'https://formspree.io/f/xoeadjwv',
   querySelector(s){
     if(s==='button[type="submit"]') return button;
     const m = s.match(/name="([^"]+)"/); return m ? fields6[m[1]] : null;
   },
   addEventListener(k,f){handlers6[k]=f;}, reportValidity(){return true;}, reset(){}
 };
 const throwingStorage = { getItem(){ throw new Error('SecurityError'); }, setItem(){ throw new Error('SecurityError'); } };
 const sb6 = {
   quoteForm:form6, document:{querySelector:()=>status6, documentElement:{lang:'en'}},
   window:{location:{pathname:'/contact',origin:'https://www.visfurn.com'}, crypto:{randomUUID:()=> 'mock-mem-lock-6'}, setTimeout(){}},
   getSessionStorage:()=>throwingStorage, track(){}, getMarketTrackingParameters:()=>null,
   FormData:MockFormData, URL,
   fetch:async()=>{ calls6++; return {ok:true, status:200, json:async()=>({ok:true})}; }
 };
 vm.runInNewContext(fragment, sb6);
 await handlers6.submit({preventDefault(){}});
 assert.equal(calls6, 1);
 await handlers6.submit({preventDefault(){}});
 assert.equal(calls6, 1, 'B02: In-memory confirmed-ID lock must prevent duplicate submit when sessionStorage throws');

 console.log('PASS: invalid form, form_start, dup-click guard, HTTP error, retry, JSON-first delivery, B01 all 400/402/403/413/415 fallbacks & final 500 error & 429 rate-limit & input preservation, and B02 in-memory dedup under blocked storage. All requests mocked.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
