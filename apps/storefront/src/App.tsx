import React, { useEffect, useMemo, useState } from 'react';
import { Link, Route, Routes, useLocation, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowUpLeft, Bookmark, Check, ChevronDown, ChevronLeft, ChevronRight, Clock3, Gem, Globe2, HeartHandshake, LockKeyhole, Menu, Minus, Plus, Search, ShieldCheck, ShoppingBag, SlidersHorizontal, Sparkles, Truck, UserRound, X } from 'lucide-react';
import { io } from 'socket.io-client';
import { api, errorText, type MaisonUser, type Product, categoryArabic, fulfillmentArabic, money } from './api';
import { AccountPage } from './AccountPage';
import { ConciergeDialog } from './ConciergeDialog';

const collections = [
  { key: 'WOMEN', title: 'عالم المرأة', subtitle: 'A STUDY IN GRACE', photo: 'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=960&q=85' },
  { key: 'MEN', title: 'عالم الرجل', subtitle: 'THE MODERN GENTLEMAN', photo: 'https://images.unsplash.com/photo-1598032895397-b9472444bf93?auto=format&fit=crop&w=960&q=85' },
  { key: 'BESPOKE_TAILORED', title: 'خصوصية التفاصيل', subtitle: 'MADE ONLY FOR YOU', photo: 'https://images.unsplash.com/photo-1592878904946-b3cd8ae243d0?auto=format&fit=crop&w=960&q=85' }
];
const fulfillmentOptions = [ { value: '', label: 'جميع القطع' }, { value: 'READY_TO_SHIP', label: 'جاهز للشحن' }, { value: 'ON_DEMAND_IMPORT', label: 'توريد عالمي' }, { value: 'BESPOKE_TAILORED', label: 'تفصيل حسب المقاس' } ];
function Pill({ children }: { children: React.ReactNode }) { return <span className="eyebrow">{children}</span>; }
function SurfaceDialog({ open, onOpenChange, title, children, className = '' }: {open:boolean;onOpenChange:(v:boolean)=>void;title:string;children:React.ReactNode;className?:string}) {
  return <Dialog.Root open={open} onOpenChange={onOpenChange}><Dialog.Portal><Dialog.Overlay className="dialog-overlay"/><Dialog.Content className={`dialog-content ${className}`} aria-describedby={undefined}><div className="dialog-head"><Dialog.Title>{title}</Dialog.Title><Dialog.Close className="icon-button" aria-label="إغلاق"><X size={20}/></Dialog.Close></div>{children}</Dialog.Content></Dialog.Portal></Dialog.Root>;
}
export { SurfaceDialog };
export function AuthDialog({ open, onOpenChange, onSuccess }: {open:boolean;onOpenChange:(v:boolean)=>void;onSuccess:()=>void}) {
  const [email,setEmail]=useState(''), [code,setCode]=useState(''), [name,setName]=useState(''), [step,setStep]=useState<0|1>(0), [busy,setBusy]=useState(false), [error,setError]=useState('');
  const reset = (v:boolean) => {onOpenChange(v);if(!v){setStep(0);setCode('');setError('');}};
  async function submit(e: React.FormEvent) {
    e.preventDefault();setError('');setBusy(true);
    try { if(step===0){await api.post('/iam/otp/request',{email});setStep(1);}else{await api.post('/iam/otp/verify',{email,code,displayName:name || undefined});reset(false);onSuccess();} }
    catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  return <SurfaceDialog title="دخول حصري إلى دارك" open={open} onOpenChange={reset}><div className="auth-intro"><LockKeyhole size={23}/><p>سجّل ببريدك الإلكتروني. سنرسل لك رمزًا لمرة واحدة دون كلمة مرور.</p></div><form onSubmit={submit} className="form-stack">
    {step===0?<><label>البريد الإلكتروني <input type="email" autoComplete="email" dir="ltr" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="you@example.com"/></label><label>الاسم المعروض (اختياري)<input value={name} onChange={e=>setName(e.target.value)} maxLength={80}/></label></>:<><p className="muted">أرسلنا الرمز إلى <b dir="ltr">{email}</b>. مدته خمس دقائق.</p><label>رمز التحقق<input dir="ltr" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value)} required placeholder="000000"/></label><button type="button" className="text-action" onClick={()=>setStep(0)}>تغيير البريد</button></>}
    {error&&<p role="alert" className="error-message">{error}</p>}<button disabled={busy} className="btn btn-dark" type="submit">{busy?'جارٍ التحقق…':step===0?'إرسال الرمز':'الدخول إلى حسابي'} <ArrowLeft size={17}/></button>
  </form></SurfaceDialog>;
}
function Header({ user, signIn, onBespoke }: {user?:MaisonUser|null;signIn:()=>void;onBespoke:()=>void}) {
  const [mobile,setMobile]=useState(false);
  return <><div className="announcement">DAR AL DAMAS · محادثة خاصة / SOURCING & BESPOKE <span>توصيل حسب التغطية إلى المحافظات السورية</span></div>
    <header className="site-header"><div className="header-inner"><button className="icon-button mobile-only" aria-label="القائمة" onClick={()=>setMobile(!mobile)}><Menu size={23}/></button>
      <nav className={`main-nav ${mobile?'nav-open':''}`} aria-label="التصفح الرئيسي"><Link to="/" onClick={()=>setMobile(false)}>المجموعات</Link><a href="/#discover" onClick={()=>setMobile(false)}>اكتشف القطع</a><button onClick={()=>{onBespoke();setMobile(false);}}>الخدمة الخاصة</button></nav>
      <Link to="/" className="brand" aria-label="MAISON DAMAS الصفحة الرئيسية"><span>MAISON</span><strong>DAMAS</strong><small>EST. DAMASCUS</small></Link>
      <div className="header-actions"><button className="header-concierge" onClick={onBespoke}>اطلب تنسيقًا خاصًا <ArrowUpLeft size={14}/></button>{user?<Link className="icon-button" to="/account" aria-label="حسابي"><UserRound size={20}/></Link>:<button className="icon-button" onClick={signIn} aria-label="تسجيل الدخول"><UserRound size={20}/></button>}</div>
    </div></header></>;
}
function ProductCard({p,onClick,rate}:{p:Product;onClick:()=>void;rate?:number|null}) {
  return <button className="product-card" onClick={onClick} aria-label={`تفاصيل ${p.titleAr}`}><div className="product-photo"><img src={p.heroImageUrl} loading="lazy" alt={p.titleAr}/><span className="product-tag">{fulfillmentArabic[p.fulfillment]}</span><span className="product-link" aria-hidden><ArrowUpLeft size={19}/></span></div><div className="product-information"><div><span className="product-brand">{p.brand}</span><h3>{p.titleAr}</h3><span className="product-subtitle">{p.subtitleAr}</span></div><div className="product-price">{money(p.priceUsd)}<small>{p.leadDaysMin}–{p.leadDaysMax} يوم</small>{rate&&rate>0?<small>≈ {Math.round(Number(p.priceUsd)*rate).toLocaleString('ar-SY')} ل.س</small>:null}</div></div></button>;
}
function ProductDetail({ p, open, onClose, request }: {p:Product|null;open:boolean;onClose:()=>void;request:(p:Product)=>void}) {
  if (!p) return null;
  return <SurfaceDialog open={open} onOpenChange={v=>!v&&onClose()} title="تفاصيل القطعة" className="product-detail-dialog"><div className="detail-grid"><img alt={p.titleAr} src={p.heroImageUrl}/><div className="detail-copy"><Pill>{p.brand}</Pill><h2>{p.titleAr}</h2><p>{p.descriptionAr}</p><div className="detail-price">{money(p.priceUsd)}</div><div className="detail-specs"><div><span>طريقة التنفيذ</span><strong>{fulfillmentArabic[p.fulfillment]}</strong></div><div><span>الخامة</span><strong>{p.fabric}</strong></div><div><span>العناية</span><strong>{p.careNotes}</strong></div><div><span>المدة التقديرية</span><strong>{p.leadDaysMin}–{p.leadDaysMax} يوم</strong></div><div><span>حجز العربون</span><strong>{p.depositPercent ? `${p.depositPercent}٪ من السعر بعد اعتماد العرض` : 'لا يتطلب عربونًا مبدئيًا'}</strong></div></div><p className="muted">تُراجع المواصفات والتوفر والرسوم النهائية قبل تأكيد الطلب.</p><button className="btn btn-dark" onClick={()=>{onClose();request(p);}}>اطلب هذه القطعة <ArrowLeft size={18}/></button></div></div></SurfaceDialog>;
}
function Home({onBespoke}:{onBespoke:(product?:Product)=>void}) {
  const [search,setSearch]=useState(''),[gender,setGender]=useState(''),[fulfillment,setFulfillment]=useState(''),[category,setCategory]=useState(''),[fabric,setFabric]=useState(''),[selected,setSelected]=useState<Product|null>(null),[filterOpen,setFilterOpen]=useState(false);
  const query = useMemo(()=>({ search, gender, fulfillment, category, fabric }),[search,gender,fulfillment,category,fabric]);
  const {data, isLoading, isError} = useQuery({queryKey:['products',query],queryFn:async()=> (await api.get<{items:Product[];total:number}>('/products',{params:Object.fromEntries(Object.entries(query).filter(([,v])=>v))})).data});
  const {data:exchange} = useQuery({queryKey:['exchange'],queryFn:async()=> (await api.get<{sypPerUsd:number|null;updatedAt:string|null}>('/products/exchange')).data,staleTime:5*60_000});
  const {data:suggest} = useQuery({queryKey:['suggestions',search],queryFn:async()=> (await api.get<{brands:string[];products:Array<{id:string;titleAr:string}>}>('/products/suggestions',{params:{q:search}})).data,enabled:search.length>=2});
  const clear=()=>{setSearch('');setGender('');setFulfillment('');setCategory('');setFabric('');};
  const goDiscover=()=>document.getElementById('discover')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  return <main><section className="hero"><div className="hero-copy"><div className="hero-kicker"><span className="tiny-line"/>MAISON DAMAS — 2027 COLLECTION</div><h1>التميّز ليس<br/><em>تفصيلاً.</em><br/>إنّه هويّتك.</h1><p>قطع مختارة بعناية، توريد من دور الأزياء العالمية، وتفصيل حصري يستجيب لكل تفصيل تختاره.</p><div className="hero-buttons"><button className="btn btn-gold" onClick={()=>onBespoke()}>ابدأ طلبك الخاص <ArrowLeft size={18}/></button><button className="btn btn-ghost" onClick={goDiscover}>استكشف المجموعة <ChevronDown size={17}/></button></div><div className="hero-meta"><span>01 — 03</span><span>WHERE HERITAGE MEETS MODERNITY</span></div></div><div className="hero-visual"><img src="https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=1400&q=88" alt="إطلالة أزياء تحريرية راقية"/><div className="hero-image-caption"><span>THE ART OF BEING YOU</span><small>حصريًا من MAISON DAMAS</small></div><span className="vertical-label">THE PRIVATE EDIT · DAMASCUS</span></div></section>
    <section className="trust-strip" aria-label="مزايا الخدمة"><div><ShieldCheck size={23}/><span><b>حجز عربون موثّق</b><small>وفق شروط الطلب والمحفظة</small></span></div><div><Gem size={23}/><span><b>مراجعة الجودة والأصالة</b><small>قبل تجهيز التسليم</small></span></div><div><HeartHandshake size={23}/><span><b>مواصفات واضحة</b><small>عروض وأسعار قابلة للمراجعة</small></span></div><div><Truck size={23}/><span><b>تغطية المحافظات</b><small>بحسب التوفر والخدمة اللوجستية</small></span></div></section>
    <section className="collections section-shell"><div className="section-heading"><div><Pill>CURATED EXPERIENCES</Pill><h2>عوالم تستحق الاكتشاف</h2></div><p>من اختياراتنا الجاهزة إلى القطعة التي تُصمّم من أجلك وحدك.</p></div><div className="collection-grid">{collections.map(c=><button key={c.key} className="collection-tile" onClick={()=>{if(c.key==='BESPOKE_TAILORED'){onBespoke();return;}setGender(c.key);goDiscover();}}><img src={c.photo} alt={c.title}/><div className="collection-shade"/><div className="collection-label"><small>{c.subtitle}</small><strong>{c.title}</strong><ArrowUpLeft size={20}/></div></button>)}</div></section>
    <section className="catalogue section-shell" id="discover"><div className="section-heading"><div><Pill>THE EDIT / 2027</Pill><h2>مختارات الدار</h2></div><p>قطع استثنائية، تفاصيل عملية، واختيارات تتجاوز الزمن.</p></div><div className="search-block"><div className="search-box"><Search size={20}/><input aria-label="ابحث عن قطعة أو علامة أو خامة" value={search} onChange={e=>setSearch(e.target.value)} placeholder="ابحث عن علامة تجارية، معطف، حرير، بدلة..."/>{search&&<button aria-label="مسح البحث" onClick={()=>setSearch('')}><X size={17}/></button>}{search.length>=2&&suggest?.products?.length? <div className="suggestions" role="listbox">{suggest.products.slice(0,5).map(x=><button key={x.id} onClick={()=>{setSearch(x.titleAr);}}>{x.titleAr}</button>)}</div>:null}</div><button className="btn btn-outline filter-button" onClick={()=>setFilterOpen(!filterOpen)} aria-expanded={filterOpen}><SlidersHorizontal size={17}/> تصفية النتائج</button></div>
      <div className="tab-bar" role="group" aria-label="طريقة تجهيز الطلب">{fulfillmentOptions.map(o=><button key={o.value} className={fulfillment===o.value?'active':''} onClick={()=>setFulfillment(o.value)} aria-pressed={fulfillment===o.value}>{o.label}</button>)}</div>
      {filterOpen&&<div className="filters-panel"><label>القسم<select value={gender} onChange={e=>setGender(e.target.value)}><option value="">الكل</option><option value="WOMEN">النساء</option><option value="MEN">الرجال</option><option value="UNISEX">للجميع</option></select></label><label>الفئة<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">كل الفئات</option>{Object.entries(categoryArabic).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>الخامة<input value={fabric} onChange={e=>setFabric(e.target.value)} placeholder="صوف، حرير، كتان"/></label><button className="text-action" onClick={clear}>إعادة تعيين الكل</button></div>}
      <div className="results-line"><span>{isLoading?'جارٍ عرض المختارات…':`${data?.total||0} قطعة في هذه المجموعة`}</span>{Object.values(query).some(Boolean)&&<button onClick={clear}>إزالة جميع عوامل التصفية <X size={14}/></button>}</div>
      {isError&&<div role="alert" className="empty-results">تعذّر تحميل المجموعة. تحقق من اتصال خادم API.</div>}
      {!isLoading&&!isError&&!data?.items.length&&<div className="empty-results">لا توجد نتائج مطابقة. <button onClick={clear} className="text-action">عرض المجموعة كاملة</button></div>}
      <div className="products-grid">{(data?.items||[]).map(p=><ProductCard key={p.id} p={p} rate={exchange?.sypPerUsd} onClick={()=>setSelected(p)}/>)}</div></section>
    <section className="concierge-banner"><div className="concierge-copy"><Pill>THE PERSONAL ATELIER</Pill><h2>رؤيتك. مقاسك.<br/><em>قطعتك الوحيدة.</em></h2><p>أرسل صورة إلهام أو فكرة، واختر القماش والتفاصيل. نرتّب مواصفات طلبك ونقدم لك عروضًا قابلة للمقارنة، قبل أي عربون.</p><button className="btn btn-gold" onClick={()=>onBespoke()}>تحدث إلى خدمة الطلب الخاص <ArrowLeft size={18}/></button></div><div className="concierge-image"><img src="https://images.unsplash.com/photo-1592878904946-b3cd8ae243d0?auto=format&fit=crop&w=1300&q=85" alt="تفاصيل صناعة الأزياء والتفصيل"/></div></section>
    <section className="footer-note section-shell"><span>MAISON DAMAS</span><p>تُعرض الأسعار بالدولار الأمريكي؛ المعادل بالليرة السورية {exchange?.sypPerUsd?'تقريبي وفق سعر صرف إداري مسجّل '+(exchange.updatedAt||''):'يُحدَّد عند اعتماد وسيلة السداد وسعر الصرف'}.  تختلف مدد التحضير والتوصيل حسب المواصفات والمحافظة. حجز الأموال داخل المحفظة لا يشكّل حساب ضمان مصرفيًا منظّمًا.</p></section>
    <ProductDetail open={!!selected} onClose={()=>setSelected(null)} p={selected} request={onBespoke}/>
  </main>;
}
export default function App() {
  const qc=useQueryClient(), location=useLocation(), navigate=useNavigate();
  const {data:user} = useQuery({queryKey:['me'],queryFn:async()=>(await api.get<MaisonUser>('/iam/me')).data,retry:false});
  const [authOpen,setAuthOpen]=useState(false),[conciergeOpen,setConciergeOpen]=useState(false),[product,setProduct]=useState<Product|undefined>();
  useEffect(()=>{if(!user)return;const socket=io({path:'/ws',withCredentials:true,transports:['websocket']});socket.on('request:update',()=>{qc.invalidateQueries({queryKey:['requests']});qc.invalidateQueries({queryKey:['wallet']});qc.invalidateQueries({queryKey:['topups']});});socket.on('disconnect',reason=>{if(reason==='io server disconnect')void api.post('/iam/refresh').then(()=>socket.connect()).catch(()=>{});});return()=>{socket.disconnect();};},[user,qc]);
  useEffect(()=>{window.scrollTo(0,0);},[location.pathname]);
  const openConcierge=(p?:Product)=>{setProduct(p);setConciergeOpen(true);};
  return <><Header user={user} signIn={()=>setAuthOpen(true)} onBespoke={()=>openConcierge()}/><Routes><Route path="/" element={<Home onBespoke={openConcierge}/>}/><Route path="/account" element={<AccountPage user={user} signIn={()=>setAuthOpen(true)} onBespoke={()=>openConcierge()}/>}/><Route path="*" element={<div className="empty-results section-shell">الصفحة غير متاحة. <Link to="/">العودة إلى المجموعة</Link></div>}/></Routes>
    <footer className="site-footer"><div><Link to="/" className="footer-logo">MAISON DAMAS</Link><span>PRIVATE FASHION HOUSE · SYRIA</span></div><p>اختيارات للنساء والرجال | توريد عالمي | تفصيل خاص</p><p>© 2027 MAISON DAMAS</p></footer>
    <AuthDialog open={authOpen} onOpenChange={setAuthOpen} onSuccess={()=>{qc.invalidateQueries({queryKey:['me']});if(location.pathname==='/account')navigate('/account');}}/>
    <ConciergeDialog product={product} open={conciergeOpen} onOpenChange={setConciergeOpen} user={user} signIn={()=>setAuthOpen(true)} onComplete={()=>{qc.invalidateQueries({queryKey:['requests']});navigate('/account');}}/>
  </>;
}
