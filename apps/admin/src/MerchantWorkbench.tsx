import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { merchantApi as api, apiError } from './merchant-api';
import './merchant.css';
import ProviderRequests from './ProviderRequests';
type Input={title:string;description:string;gender:'WOMEN'|'MEN'|'UNISEX';fulfillment:'READY_TO_SHIP'|'ON_DEMAND_IMPORT'|'BESPOKE_TAILORED';imageKey?:string};
type Draft={id:string;version:number;status:string;aiSource:string;legacyProductId?:string;spec:{input:Input;aiStructuredSpec:unknown}};
type User={id:string;displayName:string;role:string};
const initial:Input={title:'',description:'',gender:'UNISEX',fulfillment:'READY_TO_SHIP'};
export default function MerchantWorkbench(){
  const [lang,setLang]=useState<'ar'|'en'>('ar');const ar=lang==='ar';
  useEffect(()=>{document.documentElement.lang=lang;document.documentElement.dir=ar?'rtl':'ltr';},[lang,ar]);
  const t=(a:string,e:string)=>ar?a:e;
  const cache=useQueryClient();const [input,setInput]=useState<Input>(initial);
  const [email,setEmail]=useState(''),[code,setCode]=useState(''),[sent,setSent]=useState(false);
  const [notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[active,setActive]=useState<Draft|null>(null),[confirmed,setConfirmed]=useState(false);
  const [category,setCategory]=useState(''),[subcategory,setSubcategory]=useState(''),[price,setPrice]=useState(''),[stock,setStock]=useState('0'),[sizes,setSizes]=useState(''),[colors,setColors]=useState('');
  const me=useQuery({queryKey:['merchant-me'],queryFn:async()=>(await api.get<User>('/iam/me')).data,retry:false});
  const allowed=me.data?.role==='PROVIDER'||me.data?.role==='ADMIN';
  const drafts=useQuery({queryKey:['merchant-drafts',me.data?.id],enabled:allowed,queryFn:async()=>(await api.get<Draft[]>('/merchant/drafts')).data});
  async function action(fn:()=>Promise<void>){setBusy(true);setNotice('');try{await fn();}catch(e){setNotice(apiError(e));}finally{setBusy(false);}}
  function select(d:Draft){setActive(d);setInput({...d.spec.input});setConfirmed(false);setNotice('');}
  async function refresh(){await cache.invalidateQueries({queryKey:['merchant-drafts']});}
  async function upload(file?:File){if(!file)return;await action(async()=>{
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8000000)throw new Error('Unsupported file');
    const signed=(await api.post('/media/presign',{fileName:file.name,mimeType:file.type,sizeBytes:file.size})).data;
    const response=await fetch(signed.url,{method:'PUT',body:file,headers:signed.headers,credentials:'omit'});
    if(!response.ok)throw new Error('Upload failed');
    setInput(old=>({...old,imageKey:signed.key}));setNotice(t('رُفعت الصورة مؤقتًا؛ ستُفحص عند حفظ المسودة.','Uploaded temporarily; validated when saving the draft.'));
  });}
  async function save(e:React.FormEvent){e.preventDefault();await action(async()=>{
    const draft=(await api.post<Draft>('/merchant/drafts',input)).data;select(draft);await refresh();
  });}
  async function review(){if(!active)return;await action(async()=>{
    const result=await api.post<Draft>(`/merchant/drafts/${active.id}/review`,{version:active.version,factsConfirmed:true,input});select(result.data);await refresh();
  });}
  async function publish(){if(!active)return;await action(async()=>{
    const result=await api.post(`/merchant/drafts/${active.id}/publish`,{version:active.version,category,subcategory,price,stockQuantity:Number(stock),sizes:sizes.split(',').map(x=>x.trim()).filter(Boolean),colors:colors.split(',').map(x=>x.trim()).filter(Boolean)});
    setNotice(t('تم حفظ المنتج في كتالوج HighStyle: ','Product saved in the HighStyle catalog: ')+(result.data.legacyProductId||''));await refresh();setActive(null);setInput(initial);
  });}
  return <main className="merchant-shell" lang={lang} dir={ar?'rtl':'ltr'}>
    <header className="merchant-top"><a href="/admin/">HIGHSTYLE <span> / MAISON STUDIO</span></a><button type="button" onClick={()=>setLang(ar?'en':'ar')}>{ar?'English':'العربية'}</button></header>
    <section className="merchant-hero"><p>THE MERCHANDISE EDIT • LOCAL WORKSPACE</p><h1>{t('من فكرتك إلى منتج موثّق.','From an idea to a reviewed product.')}</h1><p>{t('إنشاء مسودة، مراجعة المواصفات، ثم نشر صريح عبر صلاحيات HighStyle الحالية.','Create a draft, review its specifications, then explicitly publish using your existing HighStyle permissions.')}</p></section>
    <aside className="merchant-warning" role="note">{t('تطوير محلي. لا دفعات حقيقية. تنظيم AI القائم على القواعد هو الوضع الافتراضي؛ لا نشر تلقائي ولا ضمان أصالة مستنتج من الصور.','Local development. No real payments. Rules-based AI intake is the default; no automatic publication or image-derived authenticity guarantee.')}</aside>
    <nav className="merchant-links" aria-label={t('التطبيقات المحلية','Local applications')}><a href="http://localhost:3000/ar">HighStyle</a><a href="http://localhost:3001/auth/login">{t('الإدارة الأصلية','Existing admin')}</a><a href="http://localhost:5173/">Concierge</a></nav>
    {notice&&<p role="status" className="merchant-notice">{notice}</p>}
    {!allowed?<section className="merchant-panel"><h2>{t('تسجيل الدخول إلى الاستديو','Sign in to the studio')}</h2><p>{t('لحساب التاجر الفعلي: سجّل الدخول في HighStyle على localhost، ثم اربط الجلسة. حسابات OTP المحلية للاختبار فقط.','For a real merchant: sign in to HighStyle on localhost, then connect the session. Local OTP accounts are for testing only.')}</p>
      <button disabled={busy} onClick={()=>action(async()=>{await api.get('/iam/csrf');await api.post('/iam/highstyle');await me.refetch();})}>{t('ربط جلسة HighStyle','Connect HighStyle session')}</button>
      <form onSubmit={e=>{e.preventDefault();void action(async()=>{if(!sent){await api.post('/iam/otp/request',{email});setSent(true);}else{await api.post('/iam/otp/verify',{email,code});await me.refetch();}});}}>
      <label>{t('بريد الاختبار','Test email')}<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
      {sent&&<label>{t('رمز التحقق','Verification code')}<input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value)}/></label>}
      <button disabled={busy}>{sent?t('تحقق','Verify'):t('إرسال إلى Mailpit','Send to Mailpit')}</button></form>
      {me.data&&!allowed&&<p role="alert">{t('هذا الحساب ليس تاجرًا أو مديرًا. لا تُمنح الصلاحيات من المتصفح.','This account is not a provider/admin. The browser cannot grant roles.')}</p>}
    </section>:<div className="merchant-grid"><section className="merchant-panel"><h2>{active?t('مراجعة المسودة','Review draft'):t('مسودة جديدة','New draft')}</h2>
      <form onSubmit={save}>
        <label>{t('اسم القطعة','Garment title')}<input required minLength={3} maxLength={120} value={input.title} onChange={e=>setInput({...input,title:e.target.value})}/></label>
        <label>{t('المواصفات المؤكدة','Verified description')}<textarea required minLength={10} maxLength={2000} rows={5} value={input.description} onChange={e=>setInput({...input,description:e.target.value})}/></label>
        <div className="merchant-fields"><label>{t('القسم','Department')}<select value={input.gender} onChange={e=>setInput({...input,gender:e.target.value as Input['gender']})}><option value="WOMEN">{t('نساء','Women')}</option><option value="MEN">{t('رجال','Men')}</option><option value="UNISEX">{t('للجميع','Unisex')}</option></select></label>
        <label>{t('نوع التنفيذ','Fulfillment')}<select value={input.fulfillment} onChange={e=>setInput({...input,fulfillment:e.target.value as Input['fulfillment']})}><option value="READY_TO_SHIP">{t('جاهز للشحن','Ready to ship')}</option><option value="ON_DEMAND_IMPORT">{t('توريد خاص','On-demand import')}</option><option value="BESPOKE_TAILORED">{t('تفصيل','Bespoke')}</option></select></label></div>
        <label>{t('صورة تملك حق استخدامها، حتى 8 MB','An image you have permission to use, up to 8 MB')}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>void upload(e.target.files?.[0])}/></label>
        {input.imageKey&&<p>{t('صورة مرفقة','Image attached')}</p>}
        {!active&&<button disabled={busy} type="submit">{t('تنظيم المواصفات وحفظ المسودة','Structure and save draft')}</button>}
      </form>
      {active&&<><pre className="merchant-spec" dir="ltr">{JSON.stringify(active.spec.aiStructuredSpec,null,2)}</pre><p>{t('مصدر التنظيم: ','Structuring source: ')}{active.aiSource} · {active.status}</p>
        <label className="merchant-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{t('راجعت المعلومات وحقوق الصورة. لا أنسب خامة أو علامة دون دليل.','I reviewed the facts and image rights. I do not claim unverified fabric or brand identity.')}</label>
        <button disabled={busy||!confirmed||!['DRAFT','REVIEWED'].includes(active.status)} onClick={()=>void review()}>{t('اعتماد هذه النسخة للمراجعة','Confirm reviewed version')}</button>
        {['REVIEWED','PUBLISHING'].includes(active.status)&&<fieldset><legend>{t('نشر جاهز للشحن إلى HighStyle','Publish a ready-to-ship item to HighStyle')}</legend>
          <p>{t('النشر يتطلب جلسة HighStyle وصلاحية إضافة المنتجات. التوريد والتفصيل لا يستخدمان مخزون المتجر القديم.','Publication requires a HighStyle session and Add Products permission. Import/bespoke use the separate quote lifecycle.')}</p>
          <label>{t('معرّف الفئة من HighStyle','HighStyle category ID')}<input value={category} maxLength={24} onChange={e=>setCategory(e.target.value)}/></label>
          <label>{t('معرّف الفئة الفرعية','Subcategory ID')}<input value={subcategory} maxLength={24} onChange={e=>setSubcategory(e.target.value)}/></label>
          <label>{t('السعر بعملة كتالوج HighStyle','Price in the HighStyle catalog currency')}<input type="number" min="0.01" step="0.01" value={price} onChange={e=>setPrice(e.target.value)}/></label>
          <label>{t('إجمالي المخزون','Aggregate stock')}<input type="number" min="0" step="1" value={stock} onChange={e=>setStock(e.target.value)}/></label>
          <label>{t('المقاسات مفصولة بفاصلة إنجليزية','Sizes, comma separated')}<input value={sizes} onChange={e=>setSizes(e.target.value)}/></label>
          <label>{t('الألوان مفصولة بفاصلة إنجليزية','Colors, comma separated')}<input value={colors} onChange={e=>setColors(e.target.value)}/></label>
          <p>{t('المخزون الإجمالي الحالي محفوظ؛ الحجز حسب متغير المقاس ليس مفعّلًا في هذا الإصدار.','Existing aggregate stock is preserved; per-size reservation is not enabled in this release.')}</p>
          <button disabled={busy||input.fulfillment!=='READY_TO_SHIP'||category.length!==24||subcategory.length!==24||Number(price)<=0||JSON.stringify(input)!==JSON.stringify(active.spec.input)} onClick={()=>void publish()}>{active.status==='PUBLISHING'?t('مصالحة النشر السابق','Reconcile prior publication'):t('نشر النسخة المعتمدة','Publish reviewed version')}</button>
        </fieldset>}
        <button className="merchant-secondary" onClick={()=>{setActive(null);setInput(initial);setConfirmed(false);}}>{t('العودة لمسودة جديدة','Start a new draft')}</button></>}
    </section><section className="merchant-panel"><h2>{t('مسوداتي','My drafts')}</h2>{drafts.isError&&<p role="alert">{apiError(drafts.error)}</p>}{drafts.isLoading&&<p>{t('تحميل…','Loading…')}</p>}{!drafts.data?.length&&!drafts.isLoading&&<p>{t('لا توجد مسودات بعد.','No drafts yet.')}</p>}
      {drafts.data?.map(d=><button className="merchant-draft" key={d.id} onClick={()=>select(d)}><strong>{d.spec.input.title}</strong><span>{d.status} · v{d.version} · {d.aiSource}</span></button>)}
      <button className="merchant-secondary" disabled={busy} onClick={()=>action(async()=>{await api.post('/iam/logout');cache.clear();await me.refetch();})}>{t('تسجيل الخروج','Sign out')}</button>
    </section></div>}
    {me.data?.role==='PROVIDER'&&<ProviderRequests lang={lang}/>}
  </main>;
}
