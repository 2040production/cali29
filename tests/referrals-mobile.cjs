const {chromium}=require('playwright-core'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({channel:'chrome'});try{
const p=await browser.newPage({viewport:{width:375,height:760},isMobile:true,hasTouch:true});
p.setDefaultTimeout(2800);
const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
const html=fs.readFileSync('index.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
await p.route('**/*',r=>{const path=new URL(r.request().url()).pathname.slice(1);
if(path==='index.html')return r.fulfill({contentType:'text/html',body:html});
if(path.startsWith('css/')&&fs.existsSync(path))return r.fulfill({path});
return r.abort()});
await p.goto('https://example.test/index.html#parrain=12345678-2222-4444-9999-123456789abc');
await p.evaluate(()=>{
document.querySelector('#ecran-acces')?.remove();document.querySelector('#compte-auth-vues').hidden=true;document.body.classList.add('compte-modal-ouvert');window.supabaseClient={auth:{onAuthStateChange(){},async getSession(){return {data:{session:{user:{id:'a'}}}}}},async rpc(fn,args){
if(fn!=='cali29_referral')return {data:false};
if(args.p_action==='create')window.code='bbbbbbbb-2222-4444-9999-123456789abc';
if(args.p_action==='revoke')window.code=null;
if(args.p_action==='accept')window.linked=true;
return {data:{code:window.code,linked:window.linked,history:[],members:0,points:0}}}};
document.querySelector('#compte-modal').hidden=false;document.querySelector('#compte-connecte').hidden=false;
});
await p.addScriptTag({path:'js/compte-dashboard.js'});
try{
for(const action of ['accept','create','revoke']){
await p.locator('[data-ref='+action+']').click();
if(action==='create'){
assert.match(await p.locator('[data-ref-link] input').inputValue(),/index.html#parrain=bbbb/);
for(const width of [320,375,430]){await p.setViewportSize({width,height:760});assert(await p.locator('.referral-panel').evaluate(e=>e.scrollWidth<=e.offsetWidth && e.getBoundingClientRect().right<=innerWidth));}
}
}
await p.locator('[data-ref=create]').waitFor();assert.deepEqual(errors,[]);console.log('mobile OK')
}catch(e){console.error(errors,await p.locator("[data-ref=accept]").evaluate(e=>{let a=[];while(e){a.push([e.id||e.tagName,e.hidden,e.offsetWidth,e.offsetHeight]);e=e.parentElement}return a}));throw e}
}finally{await browser.close()}})().catch(e=>{console.error(e.message.slice(-430));process.exitCode=1})