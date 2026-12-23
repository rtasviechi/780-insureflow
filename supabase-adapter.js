/* 780 InsureFlow — Supabase data adapter. Public key is safe only with RLS enabled. */
(() => {
  const SUPABASE_URL = 'https://aobsgkpfphwbbstvsgty.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_1LIlwN0eCcq7s0mqeQmF6g_RPTSuGOH';
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  const fail = (error, extra={}) => ({ok:false,error: error?.message || String(error || 'خطای نامشخص'), ...extra});
  const iso = () => new Date().toISOString();
  const faDate = () => { try { return new Intl.DateTimeFormat('en-CA-u-ca-persian',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()).replace(/-/g,'/'); } catch { return ''; } };
  const faTime = () => new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Tehran',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date());
  const cleanCode = s => String(s||'').replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).trim().replace(/\s+/g,'');
  const orderOut = r => ({orderId:r.id,orderCode:r.order_code,orderDate:r.order_date,overallStatus:r.overall_status,items:r.items||{},missingCount:r.missing_count,actionsSummary:r.actions_summary||'',generalNote:r.general_note||'',createdBy:r.created_by_username,createdByName:r.created_by_name,createdAtIso:r.created_at,updatedBy:r.updated_by_username,updatedByName:r.updated_by_name,updatedAtIso:r.updated_at,version:String(r.version||1)});
  const actionOut = r => ({actionId:r.id,orderId:r.order_id,orderCode:r.order_code,actionType:r.action_type,actionLabel:r.action_label,actionDate:r.action_date,actionTime:r.action_time,createdAtIso:r.created_at,agentUsername:r.agent_username,agentName:r.agent_name,note:r.note||''});
  async function currentProfile(){
    const {data:{user},error:ue}=await client.auth.getUser(); if(ue||!user) throw new Error('نشست شما معتبر نیست؛ دوباره وارد شوید.');
    const {data:p,error}=await client.from('profiles').select('*').eq('id',user.id).single(); if(error) throw error;
    if(!(p.is_active ?? p.active)) throw new Error('این حساب کاربری غیرفعال است.'); return {authUser:user,profile:p};
  }
  async function fetchAll(table, orderColumn='created_at', ascending=false){
    const rows=[]; let from=0; const size=500;
    while(true){const {data,error}=await client.from(table).select('*').order(orderColumn,{ascending}).range(from,from+size-1);if(error)throw error;rows.push(...(data||[]));if(!data||data.length<size)break;from+=size;}
    return rows;
  }
  async function allOrders(){return (await fetchAll('orders')).map(orderOut);}
  async function allActions(){return (await fetchAll('order_actions')).map(actionOut);}
  async function profiles(){return (await fetchAll('profiles','created_at',true)).map(p=>({username:p.username,fullName:p.full_name,role:p.role,active:(p.is_active ?? p.active),createdAtIso:p.created_at,lastLoginIso:p.last_login_at||'',isPrimaryAdmin:['reza.t','emad.h'].includes(p.username)}));}
  function perf(orders,actions,users,period='all'){
    const cut=period==='daily'?Date.now()-864e5:period==='weekly'?Date.now()-7*864e5:period==='monthly'?Date.now()-30*864e5:0; const m={};
    users.forEach(u=>m[u.username]={username:u.username,fullName:u.fullName,role:u.role,active:u.active,totalOrders:0,approvedOrders:0,followupOrders:0,actionsCount:0,callsCount:0,baleCount:0,linksCount:0});
    orders.forEach(o=>{if(cut&&Date.parse(o.updatedAtIso||o.createdAtIso)<cut)return;const k=o.updatedBy||o.createdBy;if(!m[k])m[k]={username:k,fullName:o.updatedByName||o.createdByName||k,role:'agent',active:true,totalOrders:0,approvedOrders:0,followupOrders:0,actionsCount:0,callsCount:0,baleCount:0,linksCount:0};m[k].totalOrders++;o.overallStatus==='approved'?m[k].approvedOrders++:m[k].followupOrders++;});
    actions.forEach(a=>{if(cut&&Date.parse(a.createdAtIso)<cut)return;const k=a.agentUsername;if(!m[k])m[k]={username:k,fullName:a.agentName||k,role:'agent',active:true,totalOrders:0,approvedOrders:0,followupOrders:0,actionsCount:0,callsCount:0,baleCount:0,linksCount:0};m[k].actionsCount++;if(a.actionType==='call_missing_docs')m[k].callsCount++;if(a.actionType==='bale_message')m[k].baleCount++;if(a.actionType==='completion_link_sent')m[k].linksCount++;});
    return Object.values(m).sort((a,b)=>(b.totalOrders*2+b.actionsCount)-(a.totalOrders*2+a.actionsCount));
  }
  function dashboard(orders,actions,users,period){let approved=0,followup=0;const itemMissingCounts=[0,0,0,0,0,0],actionTypeCounts={call_missing_docs:0,bale_message:0,completion_link_sent:0};orders.forEach(o=>{o.overallStatus==='approved'?approved++:followup++;for(let i=1;i<=6;i++)if(o.items?.[String(i)]?.status==='missing')itemMissingCounts[i-1]++;});actions.forEach(a=>{if(actionTypeCounts[a.actionType]!==undefined)actionTypeCounts[a.actionType]++;});return {total:orders.length,approved,followup,totalActions:actions.length,actionTypeCounts,itemMissingCounts,period,byAgent:perf(orders,actions,users,period)};}
  async function call(fn,args){
    try {
      if(fn==='serverLogin'){
        const loginValue=String(args[0]||'').trim().toLowerCase(),password=String(args[1]||'');
        // Supabase Auth requires email. Accept the Auth email in the existing username field.
        // For accounts created with the convention username@insureflow.local, accept username too.
        const email=loginValue.includes('@')?loginValue:(loginValue+'@insureflow.local');
        const {data,error}=await client.auth.signInWithPassword({email,password});if(error)return fail('ورود ناموفق بود. ایمیل ثبت‌شده در Supabase Auth را در کادر نام کاربری وارد کنید.');
        const {profile}=await currentProfile(); await client.from('profiles').update({last_login_at:iso()}).eq('id',data.user.id);
        return {ok:true,token:data.session.access_token,expiresAt:new Date(data.session.expires_at*1000).toISOString(),user:{username:profile.username,fullName:profile.full_name,role:profile.role}};
      }
      if(fn==='serverLogout'){await client.auth.signOut();return {ok:true};}
      if(fn==='serverVerifySession'){const {profile}=await currentProfile();return {ok:true,user:{username:profile.username,fullName:profile.full_name,role:profile.role},expiresAt:''};}
      if(fn==='serverChangeOwnPassword'){const {data:{user},error:ue}=await client.auth.getUser();if(ue||!user)throw new Error('نشست شما معتبر نیست.');const {error:re}=await client.auth.signInWithPassword({email:user.email,password:String(args[1]||'')});if(re)return fail('رمز عبور فعلی اشتباه است.');const {error}=await client.auth.updateUser({password:String(args[2]||'')});if(error)throw error;return {ok:true};}
      if(fn==='serverBootstrap'){
        const {profile}=await currentProfile(),orders=await allOrders(),actions=await allActions();const counts={},last={};actions.forEach(a=>{counts[a.orderId]=(counts[a.orderId]||0)+1;if(!last[a.orderId])last[a.orderId]=a;});
        const out=orders.map(o=>({...o,actionCount:counts[o.orderId]||0,lastActionLabel:last[o.orderId]?.actionLabel||'',lastActionTime:last[o.orderId]?`${last[o.orderId].actionDate} ${last[o.orderId].actionTime}`:''}));
        const manager=['admin','supervisor'].includes(profile.role),users=manager?await profiles():[];return {ok:true,user:{username:profile.username,fullName:profile.full_name,role:profile.role},orders:out,agents:users,dashboard:manager?dashboard(out,actions,users,args[1]||'weekly'):null,serverNow:{iso:iso(),jalaliDate:faDate(),jalaliTime:faTime()}};
      }
      if(fn==='serverGetDashboard'){const {profile}=await currentProfile();if(!['admin','supervisor'].includes(profile.role))return fail('دسترسی غیرمجاز');let o=await allOrders(),a=await allActions();if(args[2]){o=o.filter(x=>x.orderDate>=args[2]);a=a.filter(x=>x.actionDate>=args[2]);}if(args[3]){o=o.filter(x=>x.orderDate<=args[3]);a=a.filter(x=>x.actionDate<=args[3]);}const period=(args[2]||args[3])?'all':args[1]||'weekly',u=await profiles();return {ok:true,period,customRange:!!(args[2]||args[3]),dashboard:dashboard(o,a,u,period)};}
      if(fn==='serverCheckDuplicate'){await currentProfile();const code=cleanCode(args[1]);if(!code)return {ok:true,exists:false};const {data,error}=await client.from('orders').select('*').eq('order_code',code).maybeSingle();if(error)throw error;if(!data)return {ok:true,exists:false};const {data:acts,error:ae}=await client.from('order_actions').select('*').eq('order_id',data.id).order('created_at',{ascending:false});if(ae)throw ae;return {ok:true,exists:true,order:orderOut(data),actions:acts.map(actionOut)};}
      if(fn==='serverGetOrderDetail'){await currentProfile();const {data,error}=await client.from('orders').select('*').eq('id',args[1]).single();if(error)throw error;const {data:acts,error:ae}=await client.from('order_actions').select('*').eq('order_id',args[1]).order('created_at',{ascending:false});if(ae)throw ae;return {ok:true,order:orderOut(data),actions:acts.map(actionOut)};}
      if(fn==='serverSaveOrder'){
        const {authUser,profile}=await currentProfile(),p=args[1]||{},code=cleanCode(p.orderCode),date=String(p.orderDate||faDate()).trim();if(!code)return fail('لطفاً شماره سفارش را وارد کنید.');if(!/^\d{4}\/\d{2}\/\d{2}$/.test(date))return fail('فرمت تاریخ نامعتبر است.');
        const defs=[false,true,false,false,true,true],items={};let missing=0,pending=0;for(let i=1;i<=6;i++){const raw=p.items?.[String(i)]||{};let status=['approved','missing','na','pending'].includes(raw.status)?raw.status:'pending';if(status==='na'&&!defs[i-1])status='pending';if(status==='missing')missing++;if(status==='pending')pending++;items[String(i)]={status,note:String(raw.note||'').trim()};}if(pending===6)return fail('لطفاً وضعیت حداقل یک مورد از چک‌لیست را مشخص کنید.');
        const labels={call_missing_docs:'تماس گرفته شد بابت پیگیری نقص مدارک',bale_message:'در بله پیام ارسال شد',completion_link_sent:'لینک تکمیل مدارک ارسال شد'},acts=[...new Set((Array.isArray(p.actions)?p.actions:[]).filter(k=>labels[k]))],now=iso(),status=missing===0&&pending===0?'approved':'followup';
        let row,mode=p.orderId?'updated':'created';const payload={order_code:code,order_date:date,overall_status:status,items,missing_count:missing,actions_summary:acts.map(k=>labels[k]).join(' | '),general_note:String(p.generalNote||'').trim(),updated_by:authUser.id,updated_by_username:profile.username,updated_by_name:profile.full_name,updated_at:now};
        if(p.orderId){const {data:old,error:oe}=await client.from('orders').select('*').eq('id',p.orderId).single();if(oe)throw oe;const {data,error}=await client.from('orders').update({...payload,version:(old.version||1)+1}).eq('id',p.orderId).select().single();if(error)throw error;row=data;}else{const {data,error}=await client.from('orders').insert({...payload,created_by:authUser.id,created_by_username:profile.username,created_by_name:profile.full_name,created_at:now,version:1}).select().single();if(error){if(error.code==='23505')return fail('این شماره سفارش قبلاً ثبت شده است.',{duplicate:true});throw error;}row=data;}
        if(acts.length){const records=acts.map(k=>({order_id:row.id,order_code:code,action_type:k,action_label:labels[k],action_date:faDate(),action_time:faTime(),created_at:now,agent_id:authUser.id,agent_username:profile.username,agent_name:profile.full_name,note:payload.general_note}));const {error}=await client.from('order_actions').insert(records);if(error)throw error;}
        const {data:ar,error:ae}=await client.from('order_actions').select('*').eq('order_id',row.id).order('created_at',{ascending:false});if(ae)throw ae;return {ok:true,mode,order:orderOut(row),actions:ar.map(actionOut)};
      }
      if(fn==='serverDeleteOrder'){await currentProfile();const {data,error}=await client.from('orders').delete().eq('id',args[1]).select('id,order_code').single();if(error)throw error;return {ok:true,deletedOrderId:data.id,deletedOrderCode:data.order_code,deletedActionsCount:0};}
      if(fn==='serverListUsers'){const {profile}=await currentProfile();if(profile.role!=='admin')return fail('این بخش فقط برای مدیر سامانه مجاز است.');const u=await profiles(),o=await allOrders(),a=await allActions(),pm={};perf(o,a,u,'all').forEach(x=>pm[x.username]=x);return {ok:true,users:u.map(x=>({...x,stats:pm[x.username]||{totalOrders:0,approvedOrders:0,followupOrders:0,actionsCount:0}}))};}
      if(fn==='serverSaveUser'){
        const {profile}=await currentProfile();if(profile.role!=='admin')return fail('این بخش فقط برای مدیر سامانه مجاز است.');
        const {data,error}=await client.functions.invoke('manage-user',{body:args[1]||{}});if(error)throw error;if(!data?.ok)return data||fail('ذخیره کاربر انجام نشد.');
        const u=await profiles(),o=await allOrders(),a=await allActions(),pm={};perf(o,a,u,'all').forEach(x=>pm[x.username]=x);
        return {ok:true,users:u.map(x=>({...x,stats:pm[x.username]||{totalOrders:0,approvedOrders:0,followupOrders:0,actionsCount:0}}))};
      }
      if(fn==='serverToggleUserActive'){
        const {authUser,profile}=await currentProfile();if(profile.role!=='admin')return fail('این بخش فقط برای مدیر سامانه مجاز است.');
        const username=String(args[1]||'').toLowerCase(),active=!!args[2];
        if(username===profile.username&&!active)return fail('امکان غیرفعال کردن حساب خودتان وجود ندارد.');
        if(['reza.t','emad.h'].includes(username)&&!active)return fail('امکان غیرفعال کردن مدیر اصلی سامانه وجود ندارد.');
        const {error}=await client.from('profiles').update({is_active:active}).eq('username',username);if(error)throw error;
        const u=await profiles(),o=await allOrders(),a=await allActions(),pm={};perf(o,a,u,'all').forEach(x=>pm[x.username]=x);
        return {ok:true,users:u.map(x=>({...x,stats:pm[x.username]||{totalOrders:0,approvedOrders:0,followupOrders:0,actionsCount:0}}))};
      }
      if(fn==='serverExportPdf')return fail('گزارش PDF در نسخه GitHub Pages از پنجره چاپ مرورگر و گزینه ذخیره به PDF استفاده می‌کند.');
      return fail('عملیات پشتیبانی نشده: '+fn);
    } catch(e){return fail(e, {authError:/JWT|session|authenticated|نشست/i.test(e?.message||'')});}
  }
  window.InsureFlowSupabase={client,call};
})();
