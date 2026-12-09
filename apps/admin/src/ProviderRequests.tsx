import React,{useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {merchantApi as api,apiError} from './merchant-api';
type Summary={id:string;title:string;gender?:string;fulfillment?:string;countryCode:string;governorate:string;status:string};
export default function ProviderRequests({lang}:{lang:'ar'|'en'}){
 const t=(ar:string,en:string)=>lang==='ar'?ar:en;const cache=useQueryClient();
 const [selected,setSelected]=useState(''),[price,setPrice]=useState(''),[days,setDays]=useState('14'),[percent,setPercent]=useState('30'),[notes,setNotes]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const open=useQuery({queryKey:['provider-opportunities'],queryFn:async()=>(await api.get<Summary[]>('/requests/provider/opportunities')).data,refetchInterval:30000});
 const assigned=useQuery({queryKey:['provider-assigned'],queryFn:async()=>(await api.get<Summary[]>('/requests/provider/assigned')).data});
 async function quote(e:React.FormEvent){e.preventDefault();setBusy(true);setNotice('');try{await api.post(`/requests/${selected}/quotes`,{priceUsd:price,depositPercent:Number(percent),estimatedDays:Number(days),notes});setNotice(t('أُرسل العرض؛ لا يُحجز أي رصيد قبل قبول العميل.','Quote sent; no funds are held until customer acceptance.'));setSelected('');await cache.invalidateQueries({queryKey:['provider-opportunities']});}catch(e){setNotice(apiError(e));}finally{setBusy(false);}}
 return <section className="merchant-panel" style={{marginTop:24}}><h2>{t('طلبات التوريد والتفصيل','Import and bespoke requests')}</h2><p>{t('تظهر هنا الملخصات التي وافق العميل على مشاركتها. المقاسات والصور لا تُعرض أثناء المنافسة على العرض.','Only customer-approved shared summaries appear here. Measurements and reference images are not exposed during bidding.')}</p>
 {notice&&<p role="status">{notice}</p>}{open.isError&&<p role="alert">{apiError(open.error)}</p>}
 <div className="merchant-fields"><div><h3>{t('عروض مطلوبة','Open opportunities')}</h3>{open.data?.map(r=><button key={r.id} className="merchant-draft" onClick={()=>setSelected(r.id)}><strong>{r.title}</strong><span>{r.countryCode} · {r.governorate} · {r.fulfillment}</span></button>)}{open.data?.length===0&&<p>{t('لا توجد طلبات مشتركة حاليًا.','No shared opportunities at present.')}</p>}</div>
 <div><h3>{t('الطلبات المسندة إليّ','Assigned to me')}</h3>{assigned.data?.map(r=><div key={r.id}><strong>{r.title}</strong><p>{r.status} · {r.governorate}</p></div>)}{assigned.data?.length===0&&<p>{t('لا توجد عروض مقبولة بعد.','No accepted quotes yet.')}</p>}</div></div>
 {selected&&<form onSubmit={quote}><fieldset><legend>{t('عرض سعر','Provider quote')}</legend>
 <label>{t('السعر USD','Price USD')}<input required inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" value={price} onChange={e=>setPrice(e.target.value)}/></label>
 <label>{t('نسبة العربون، محاكاة فقط','Deposit percentage, simulation only')}<input required type="number" min="10" max="100" value={percent} onChange={e=>setPercent(e.target.value)}/></label>
 <label>{t('المدة المقدرة بالأيام','Estimated days')}<input required type="number" min="1" max="365" value={days} onChange={e=>setDays(e.target.value)}/></label>
 <label>{t('الخامة والشروط والملاحظات','Fabric, terms and notes')}<textarea required minLength={3} maxLength={1000} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
 <button disabled={busy}>{t('إرسال عرض قابل للمراجعة','Submit quote for review')}</button></fieldset></form>}
 </section>;
}
