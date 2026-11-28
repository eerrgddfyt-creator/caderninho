/* Brasa API · Cloudflare Worker (0.5.0). Ponte entre o app, a API oficial da Kick e o Supabase.
   Segredos: KICK_CLIENT_ID, KICK_CLIENT_SECRET, SUPABASE_SECRET_KEY (chave secreta: só aqui, nunca no site)
   Variáveis: SUPABASE_URL (https://xxxx.supabase.co) · opcionais: ALLOW_ORIGIN, DEFAULT_LANG
   Rotas: GET /health · /top · /lives · /chat/watch?slug= · POST /webhook (Kick -> Brasa) · cron: limpeza */
const SLUG=/^[a-z0-9_-]{2,25}$/i,HEX=/^#[0-9a-f]{6}$/i,ids=new Map();let tok={v:'',exp:0},pk={k:null,at:0};
const cors=env=>({'access-control-allow-origin':env.ALLOW_ORIGIN||'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'content-type',vary:'origin'});
const json=(o,env,s=200,x={})=>new Response(JSON.stringify(o),{status:s,headers:{'content-type':'application/json',...cors(env),...x}});
async function token(env){if(tok.v&&Date.now()<tok.exp)return tok.v;
const r=await fetch('https://id.kick.com/oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',client_id:env.KICK_CLIENT_ID,client_secret:env.KICK_CLIENT_SECRET})});
if(!r.ok)throw new Error('token '+r.status);const j=await r.json();tok={v:j.access_token,exp:Date.now()+Math.max(60,(j.expires_in||3600)-300)*1e3};return tok.v}
async function kick(env,path,opt={}){const r=await fetch('https://api.kick.com/public/v1'+path,{...opt,headers:{authorization:'Bearer '+await token(env),'content-type':'application/json'}});
if(!r.ok)throw new Error('kick '+r.status);const t=await r.text();return(t?JSON.parse(t).data:null)||[]}
const sbx=(env,path,opt={})=>fetch(env.SUPABASE_URL+'/rest/v1/'+path,{...opt,headers:{apikey:env.SUPABASE_SECRET_KEY,'content-type':'application/json',...(opt.headers||{})}});
const norm=s=>({slug:s.slug,title:s.stream_title,category:s.category&&s.category.name||'',viewers:s.viewer_count|0,startedAt:s.started_at,thumbnail:s.thumbnail||'',avatar:s.profile_picture||''});
/* slug -> id do streamer (a Kick recusa o pedido inteiro se um nome não existir, então há plano B canal a canal) */
async function resolve(env,slugs){const miss=slugs.filter(s=>!ids.has(s));
if(miss.length){try{(await kick(env,'/channels?'+miss.map(s=>'slug='+s).join('&'))).forEach(c=>ids.set(String(c.slug).toLowerCase(),c.broadcaster_user_id))}
catch(e){for(const s of miss){try{const c=(await kick(env,'/channels?slug='+s))[0];if(c)ids.set(s,c.broadcaster_user_id)}catch(_){}}}}
return slugs.map(s=>ids.get(s)).filter(Boolean)}
/* ---- Chat da Kick: assinatura do webhook (RSA SHA-256 sobre id.timestamp.corpo, chave pública da Kick) ---- */
async function pubKey(fresh){if(!fresh&&pk.k&&Date.now()-pk.at<6*3600e3)return pk.k;
const t=(await(await fetch('https://api.kick.com/public/v1/public-key')).text()).replace(/\\n/g,'\n'),m=/-----BEGIN PUBLIC KEY-----([\s\S]*?)-----END PUBLIC KEY-----/.exec(t);if(!m)throw new Error('chave pública não encontrada');
const der=Uint8Array.from(atob(m[1].replace(/\s/g,'')),c=>c.charCodeAt(0));
pk={k:await crypto.subtle.importKey('spki',der,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']),at:Date.now()};return pk.k}
async function verify(req,raw){const id=req.headers.get('kick-event-message-id'),ts=req.headers.get('kick-event-message-timestamp'),sig=req.headers.get('kick-event-signature');
if(!id||!ts||!sig||!(Math.abs(Date.now()-Date.parse(ts))<10*60e3))return false;
let s;try{s=Uint8Array.from(atob(sig),c=>c.charCodeAt(0))}catch(e){return false}const data=new TextEncoder().encode(id+'.'+ts+'.'+raw);
for(const fresh of[false,true]){try{if(await crypto.subtle.verify('RSASSA-PKCS1-v1_5',await pubKey(fresh),s,data))return true}catch(e){}}return false}
const bucket=new Map();/* no máximo ~6 mensagens/s por canal (canais enormes viram uma amostra) */
const allow=r=>{const n=Date.now(),b=bucket.get(r)||{t:8,at:n};b.t=Math.min(8,b.t+(n-b.at)*6/1e3);b.at=n;const ok=b.t>=1;if(ok)b.t--;bucket.set(r,b);return ok};
async function ingest(env,raw){const j=JSON.parse(raw),b=j.broadcaster||{},s=j.sender||{},idn=s.identity||{},room=String(b.channel_slug||b.username||'').toLowerCase();
if(!SLUG.test(room)||!j.message_id||!allow(room))return;
const body=String(j.content||'').replace(/\[emote:\d+:([^\]]*)\]/g,':$1:').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,500);if(!body)return;
const row={msg_id:String(j.message_id).slice(0,64),room,sender:String(s.username||'?').slice(0,40),color:HEX.test(idn.username_color||'')?idn.username_color:null,badges:Array.isArray(idn.badges)?idn.badges.map(x=>String(x&&x.type||'')).filter(Boolean).slice(0,3).join(','):'',body};
await sbx(env,'kick_chat?on_conflict=msg_id',{method:'POST',headers:{prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify([row])})}
/* O app chama isto ao abrir uma live: garante a assinatura do chat daquele canal (só canais ao vivo, no máximo 40 ao mesmo tempo) */
async function watch(env,slug){if(!SLUG.test(slug))return{ok:false,reason:'canal inválido'};if(!env.SUPABASE_URL||!env.SUPABASE_SECRET_KEY)return{ok:false,reason:'servidor sem Supabase configurado'};
const[bid]=await resolve(env,[slug]);if(!bid)return{ok:false,reason:'canal não encontrado'};
const now=Date.now(),have=(await(await sbx(env,'kick_subs?room=eq.'+slug+'&select=*')).json())[0];
if(have&&now-Date.parse(have.last_active)<3*3600e3){if(now-Date.parse(have.last_active)>10*60e3)await sbx(env,'kick_subs?room=eq.'+slug,{method:'PATCH',body:JSON.stringify({last_active:new Date().toISOString()})});return{ok:true}}
if(!(await kick(env,'/livestreams?broadcaster_user_id='+bid)).length)return{ok:false,reason:'canal offline'};
if((await(await sbx(env,'kick_subs?select=room&last_active=gt.'+new Date(now-3*3600e3).toISOString())).json()).length>=40)return{ok:false,reason:'limite de canais ao mesmo tempo'};
const res=await kick(env,'/events/subscriptions',{method:'POST',body:JSON.stringify({broadcaster_user_id:bid,events:[{name:'chat.message.sent',version:1}],method:'webhook'})});
if(res[0]&&res[0].error)return{ok:false,reason:'Kick: '+res[0].error};
await sbx(env,'kick_subs?on_conflict=room',{method:'POST',headers:{prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify([{room:slug,broadcaster_id:bid,subscription_id:res[0]&&res[0].subscription_id||null,last_active:new Date().toISOString()}])});return{ok:true}}
/* Limpeza (agende em Triggers > Cron, a cada 3 horas): cancela assinaturas paradas e apaga mensagens antigas */
async function cleanup(env){if(!env.SUPABASE_URL||!env.SUPABASE_SECRET_KEY)return;const old=new Date(Date.now()-3*3600e3).toISOString(),subs=await(await sbx(env,'kick_subs?last_active=lt.'+old+'&select=*')).json();
if(Array.isArray(subs)&&subs.length){const q=subs.map(s=>s.subscription_id).filter(Boolean).map(i=>'id='+encodeURIComponent(i)).join('&');if(q){try{await kick(env,'/events/subscriptions?'+q,{method:'DELETE'})}catch(e){}}await sbx(env,'kick_subs?last_active=lt.'+old,{method:'DELETE'})}
await sbx(env,'kick_chat?created_at=lt.'+new Date(Date.now()-2*864e5).toISOString(),{method:'DELETE'})}
export default{async fetch(req,env,ctx){const u=new URL(req.url);
if(req.method==='OPTIONS')return new Response(null,{headers:cors(env)});
if(u.pathname==='/webhook'){if(req.method!=='POST')return json({error:'método não permitido'},env,405);const raw=await req.text();
if(!(await verify(req,raw)))return json({error:'assinatura inválida'},env,401);
if(req.headers.get('kick-event-type')==='chat.message.sent')ctx.waitUntil(ingest(env,raw).catch(()=>{}));return json({ok:true},env)}
if(req.method!=='GET')return json({error:'método não permitido'},env,405);
if(u.pathname==='/health')return json({ok:!!(env.KICK_CLIENT_ID&&env.KICK_CLIENT_SECRET),chat:!!(env.SUPABASE_URL&&env.SUPABASE_SECRET_KEY)},env);
if(u.pathname==='/chat/watch')return json(await watch(env,String(u.searchParams.get('slug')||'').toLowerCase()).catch(e=>({ok:false,reason:String(e.message||e)})),env);
const cache=typeof caches!=='undefined'?caches.default:null,key=new Request(u.toString()),hit=cache&&await cache.match(key);
if(hit)return new Response(hit.body,{headers:{...Object.fromEntries(hit.headers),...cors(env)}});
try{let lives;
if(u.pathname==='/top'){const n=Math.min(Math.max(+u.searchParams.get('limit')||24,1),48);lives=await kick(env,'/livestreams?limit='+n+'&sort=viewer_count&language='+encodeURIComponent(env.DEFAULT_LANG||'pt'))}
else if(u.pathname==='/lives'){const slugs=[...new Set((u.searchParams.get('slugs')||'').toLowerCase().split(',').filter(s=>SLUG.test(s)))].slice(0,30),b=await resolve(env,slugs);lives=b.length?await kick(env,'/livestreams?'+b.map(i=>'broadcaster_user_id='+i).join('&')):[]}
else return json({error:'rota não encontrada'},env,404);
const res=json({lives:lives.map(norm),at:Date.now()},env,200,{'cache-control':'public, max-age=45'});if(cache)ctx.waitUntil(cache.put(key,res.clone()));return res}
catch(e){return json({error:String(e.message||e)},env,502)}},
async scheduled(ev,env,ctx){ctx.waitUntil(cleanup(env).catch(()=>{}))}};
