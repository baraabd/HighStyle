"use client";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@apollo/client";
import { MERCHANT_AI_STATUS, SUGGEST_PHYSICAL_PRODUCT } from "@/GraphQL/Queries/maisonMerchantQueries";

export type MerchantDraft={title:string;description:string;metaTitle:string;metaDescription:string;colors:string[];tags:string[]};

async function preparePhoto(file:File):Promise<File>{
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>8*1024*1024)throw Error("Invalid product photo");
  const bitmap=await createImageBitmap(file);
  try{
    if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>40_000_000)throw Error("Invalid image dimensions");
    const scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext("2d");if(!ctx)throw Error("Image processing unavailable");
    ctx.fillStyle="#FFFFFF";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/jpeg",.82));
    if(!blob||blob.size>3*1024*1024)throw Error("Image exceeds analysis limit");
    return new File([blob],"product-analysis.jpg",{type:"image/jpeg"});
  }finally{bitmap.close();}
}
export default function MerchantAiAssist({ar,onApply}:{ar:boolean;onApply:(draft:MerchantDraft,photo:File|null)=>void}){
  const tr=(a:string,b:string)=>ar?a:b;
  const status=useQuery<{ merchantProductAiEnabled: boolean }>(MERCHANT_AI_STATUS,{fetchPolicy:"network-only"});
  const [generate]=useMutation<{ suggestPhysicalProduct: MerchantDraft }>(SUGGEST_PHYSICAL_PRODUCT);
  const [file,setFile]=useState<File|null>(null);
  const [preview,setPreview]=useState("");
  const [notes,setNotes]=useState("");
  const [consent,setConsent]=useState(false);
  const [retain,setRetain]=useState(true);
  const [busy,setBusy]=useState(false);
  const running=useRef(false);
  const [draft,setDraft]=useState<MerchantDraft|null>(null);
  const [error,setError]=useState("");
  const [applied,setApplied]=useState(false);
  useEffect(()=>{if(!file){setPreview("");return;}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url);},[file]);
  const clearDraft=()=>{setDraft(null);setApplied(false);setError("");};
  const analyze=async()=>{
    if(running.current||!consent||(!file&&!notes.trim())||!status.data?.merchantProductAiEnabled)return;
    running.current=true;setBusy(true);setError("");setDraft(null);setApplied(false);
    try{
      const image=file?await preparePhoto(file):null;
      const response=await generate({variables:{input:{notes:notes.trim(),language:ar?"ar":"en",consent:true},image}});
      if(!response.data?.suggestPhysicalProduct)throw Error("Empty draft");
      setDraft(response.data.suggestPhysicalProduct);
    }catch(_){setError(tr("تعذر إنشاء المسودة. تحقق من الصورة وتشغيل API وإعداد AI، أو تابع الإدخال اليدوي.","Could not generate the draft. Check image, API and AI settings, or continue manually."));}
    finally{running.current=false;setBusy(false);}
  };
  return <section className="md-ai-panel" dir={ar?"rtl":"ltr"} aria-labelledby="merchant-ai-heading">
    <div className="md-ai-head"><span className="md-studio-kicker">HIGHSTYLE / PRODUCT AI</span><h2 id="merchant-ai-heading">{tr("من صورة إلى مسودة منتج","From photograph to product draft")}</h2><p>{tr("حلّل صورة القطعة أو وصفها، وراجع الاسم والوصف والوسوم قبل نقلها إلى نموذج الإضافة الأصلي.","Analyze a garment photograph or description and review the draft before copying it into the original product form.")}</p></div>
    {status.error?<p role="alert" className="md-studio-warning">{tr("لا يمكن التحقق من صلاحية AI. تحقق من جلسة HighStyle وخدمة API.","AI access could not be verified. Check your HighStyle session and API.")}</p>:status.loading?<p role="status">{tr("التحقق من توفر AI…","Checking AI availability…")}</p>:!status.data?.merchantProductAiEnabled?<p className="md-studio-warning">{tr("الذكاء الاصطناعي معطّل افتراضيًا لتجنب التكلفة. يمكنك إضافة المنتج يدويًا دون تغيير.","AI is off by default to avoid costs. Manual product entry remains available.")}</p>:null}
    <div className="md-ai-grid">
      <div className="md-ai-photo">{preview?<img src={preview} alt={tr("صورة المنتج المختارة","Selected product photo")}/>:<div><span aria-hidden="true">HS</span><p>{tr("صورة القطعة الأصلية","Original product photograph")}</p></div>}
      <label className="md-ai-label" htmlFor="merchant-ai-file">{tr("رفع صورة JPEG أو PNG أو WebP حتى 8 MB","Upload JPEG, PNG or WebP up to 8 MB")}</label>
      <input id="merchant-ai-file" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{clearDraft();const photo=e.target.files?.[0]||null;if(photo&&(!["image/jpeg","image/png","image/webp"].includes(photo.type)||photo.size>8*1024*1024)){setFile(null);e.target.value="";setError(tr("اختر صورة صالحة ضمن الحجم المحدد.","Choose a valid image within the size limit."));}else setFile(photo);}}/>
      {file&&<button type="button" disabled={busy} className="md-studio-secondary" onClick={()=>{setFile(null);clearDraft();const node=document.getElementById("merchant-ai-file") as HTMLInputElement|null;if(node)node.value="";}}>{tr("إزالة الصورة","Remove photo")}</button>}</div>
      <div className="md-ai-inputs"><label className="md-ai-label" htmlFor="merchant-ai-notes">{tr("تفاصيل مؤكدة عن القطعة","Verified garment details")}</label>
      <textarea id="merchant-ai-notes" className="form-control" rows={5} maxLength={2000} value={notes} disabled={busy} onChange={e=>{setNotes(e.target.value);clearDraft();}} placeholder={tr("مثل نوع القطعة، اللون، الخامة المؤكدة…","Garment type, color, confirmed fabric…")}/>
      <label className="md-ai-check"><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/><span>{tr("أوافق على إرسال صورة المنتج والملاحظات إلى OpenAI للتحليل. قد يترتب على العملية تكلفة. لا ترفع صور عملاء أو بيانات شخصية.","I agree to send the product image and notes to OpenAI. Usage may incur charges. Do not upload customer photos or personal data.")}</span></label>
      <button type="button" className="md-studio-primary" onClick={analyze} disabled={busy||!consent||(!file&&!notes.trim())||!status.data?.merchantProductAiEnabled}>{busy?tr("إنشاء المسودة…","Generating draft…"):tr("إنشاء مسودة AI","Generate AI draft")}</button></div>
    </div>
    {error&&<p role="alert" className="md-studio-warning">{error}</p>}
    {draft&&<div className="md-ai-review"><span className="md-studio-kicker">02 / REVIEW</span><h3>{tr("راجع اقتراح الذكاء الاصطناعي","Review AI suggestion")}</h3><h4>{draft.title}</h4><p>{draft.description}</p><dl><dt>{tr("الألوان","Colors")}</dt><dd>{draft.colors.join(", ")||"—"}</dd><dt>{tr("الوسوم","Tags")}</dt><dd>{draft.tags.join(", ")||"—"}</dd><dt>{tr("عنوان SEO","SEO title")}</dt><dd>{draft.metaTitle||"—"}</dd><dt>{tr("وصف SEO","SEO description")}</dt><dd>{draft.metaDescription||"—"}</dd></dl>
    <p>{tr("راجع التفاصيل؛ لا يُعتمد تخمين للماركة أو الأصالة أو الخامة أو السعر. الضغط التالي ينسخ المسودة فقط ولا ينشر منتجًا.","Verify all details. No inferred brand, authenticity, fabric or price is authoritative. The next button only copies the draft, never publishes.")}</p>
    {file&&<label className="md-ai-check"><input type="checkbox" checked={retain} onChange={e=>setRetain(e.target.checked)}/>{tr("أضف الصورة الأصلية إلى نموذج المنتج إن توفرت مساحة","Attach original photo to product form if space is available")}</label>}
    <button className="md-studio-primary" type="button" disabled={applied} onClick={()=>{onApply(draft,retain?file:null);setApplied(true);}}>{applied?tr("نُقلت المسودة — راجع النموذج","Draft copied — review the form"):tr("استخدام المسودة في نموذج HighStyle","Use draft in HighStyle form")}</button></div>}
  </section>;
}
