"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@apollo/client";
import { Archive, Box, Edit3, Image, Plus, Search, ShoppingBag } from "react-feather";
import { GET_USER, type Me } from "@/GraphQL/Queries/userQueries";
import { GET_MERCHANT_PHYSICAL_PRODUCTS } from "@/GraphQL/Queries/maisonMerchantQueries";

type Entry = { id:string; title:string; SKU:string; price:number; stockQuantity:number; availableQuantity:number; status:string; images?:string[]; category?:{name:string} };
export default function CatalogStudio(){
  const pathname=usePathname();
  const lang=pathname?.split("/")[1]||"en";
  const ar=lang==="ar";
  const tr=(a:string,b:string)=>ar?a:b;
  const [page,setPage]=useState(1);
  const [searchText,setSearchText]=useState("");
  const [search,setSearch]=useState("");
  const [inStock,setInStock]=useState(false);
  const account=useQuery<Me>(GET_USER,{fetchPolicy:"cache-first"});
  const permissions=account.data?.me?.permissions||[];
  const has=(name:string)=>permissions.some(p=>p.module==="Products"&&p.name===name);
  const canAdd=has("Add Products"), canEdit=has("Edit Products");
  const canView=!!account.data?.me?.company&&(canAdd||canEdit||has("Delete Products"));
  const catalog=useQuery<{ merchantPhysicalProducts: { products: Entry[]; total: number; totalPages: number } }>(GET_MERCHANT_PHYSICAL_PRODUCTS,{skip:!canView,fetchPolicy:"network-only",notifyOnNetworkStatusChange:true,variables:{pagination:{page,limit:12},search:search||null,inStock}});
  const root="/"+lang;
  const add=root+"/products/physical/add-product";
  const result=catalog.error?undefined:catalog.data?.merchantPhysicalProducts;
  const products:Entry[]=result?.products||[];
  if(account.loading&&!account.data) return <main className="md-studio"><p role="status">{tr("جارٍ التحقق من الحساب…","Verifying account…")}</p></main>;
  if(account.error||!canView) return <main className="md-studio"><section className="md-studio-panel"><h1>{tr("بوابة التاجر","Merchant portal")}</h1><p role="alert">{tr("لا يمكن الوصول إلى كتالوج التاجر. سجّل الدخول بحساب HighStyle تابع لشركة وله صلاحيات المنتجات.","Merchant access requires a HighStyle company staff account with product permissions.")}</p><Link className="md-studio-secondary" href="/auth/login">{tr("تسجيل الدخول","Sign in")}</Link></section></main>;
  return <main className="md-studio md-merchant-shell" dir={ar?"rtl":"ltr"}>
    <nav className="md-merchant-nav" aria-label={tr("قائمة التاجر","Merchant navigation")}>
      <Link aria-current="page" href={root+"/merchant"}><ShoppingBag size={17}/>{tr("بوابة التاجر","Merchant")}</Link>
      <Link href={root+"/dashboard"}>{tr("لوحة الإدارة","Administration")}</Link>
      {canAdd&&<Link href={add}>{tr("إضافة منتج","Add product")}</Link>}
      {canAdd&&<Link href={add+"?mode=ai"}>{tr("استديو AI","AI studio")}</Link>}
    </nav>
    <header className="md-merchant-hero">
      <div><span className="md-merchant-kicker">HIGHSTYLE / THE MERCHANT EDIT · 2027</span>
      <h1>{tr("مجموعتك. بتوقيعك.","Your collection. Your signature.")}</h1>
      <p>{tr("مساحة عمل لإدارة منتجات شركتك الفعلية، من الصورة الأولى إلى نشر المنتج في متجر HighStyle.","An editorial workspace for your company's real catalog, from the first photograph to publication in HighStyle.")}</p>
      <div className="md-studio-actions">{canAdd&&<Link className="md-merchant-gold" href={add+"?mode=ai"}><Image size={18}/>{tr("إضافة منتج بالذكاء الاصطناعي","Create with AI")}</Link>}{canAdd&&<Link className="md-merchant-outline" href={add}><Plus size={18}/>{tr("إضافة يدوية","Add manually")}</Link>}</div></div>
      <div className="md-merchant-seal" aria-hidden="true"><span>HS</span><small>MAISON EDITORIAL</small></div>
    </header>
    <div className="md-merchant-summary">
      <div><Archive size={19}/><span>{search||inStock?tr("النتائج المطابقة","Matching products"):tr("منتجات الشركة","Company products")}</span><strong>{catalog.loading?"—":result?.total??"—"}</strong></div>
      <div><Box size={19}/><span>{tr("متوفر في الصفحة الحالية","Available on this page")}</span><strong>{catalog.loading?"—":products.filter(p=>p.status==="Available"&&p.availableQuantity>0).length}</strong></div>
      <div><ShoppingBag size={19}/><span>{tr("المخزون المتاح في الصفحة","Available units on this page")}</span><strong>{catalog.loading?"—":products.reduce((n,p)=>n+Math.max(0,p.availableQuantity||0),0)}</strong></div>
    </div>
    <section className="md-studio-panel" aria-label={tr("كتالوج الشركة","Company catalog")}>
      <div className="md-studio-toolbar"><div><span className="md-studio-kicker">01 / COLLECTION</span><h2>{tr("كتالوج منتجاتك","Your product catalog")}</h2></div>
        <form className="md-merchant-search" onSubmit={e=>{e.preventDefault();setPage(1);setSearch(searchText.trim());}}>
          <input className="md-studio-search" type="search" maxLength={120} value={searchText} onChange={e=>setSearchText(e.target.value)} aria-label={tr("البحث باسم المنتج أو SKU","Search by title or SKU")} placeholder={tr("اسم المنتج أو SKU","Product title or SKU")}/>
          <button className="md-studio-secondary" type="submit"><Search size={16}/>{tr("بحث","Search")}</button>
        </form></div>
      <div className="md-merchant-filters"><button type="button" className="md-studio-secondary" aria-pressed={!inStock} onClick={()=>{setPage(1);setInStock(false);}}>{tr("الكل","All")}</button>
      <button type="button" className="md-studio-secondary" aria-pressed={inStock} onClick={()=>{setPage(1);setInStock(true);}}>{tr("المتوفر","In stock")}</button>
      <button type="button" className="md-studio-secondary" onClick={()=>{setSearch("");setSearchText("");setPage(1);setInStock(false);}}>{tr("مسح الفلاتر","Reset")}</button></div>
      {catalog.error?<div role="alert" className="md-studio-warning">{tr("تعذّر تحميل الكتالوج. تحقق من تشغيل API وصلاحيات الحساب.","Catalog unavailable. Check the API and your permissions.")}<button type="button" className="md-studio-secondary" onClick={()=>catalog.refetch().catch(()=>{})}>{tr("إعادة المحاولة","Retry")}</button></div>:catalog.loading?<p role="status" className="md-studio-empty">{tr("تحميل المنتجات…","Loading products…")}</p>:products.length===0?<p className="md-studio-empty">{tr("لا توجد منتجات مطابقة.","No matching products.")}</p>:
      <div className="md-merchant-products">{products.map(p=>{
        const src=p.images?.find(v=>typeof v==="string"&&v.startsWith("/uploads/"));
        return <article className="md-merchant-product" key={p.id}><div className="md-merchant-photo">{src?<img src={src} alt={p.title} loading="lazy"/>:<span aria-hidden="true">HS</span>}<span className={"md-studio-status "+(p.status==="Available"&&p.availableQuantity>0?"is-available":"")}>{p.status==="Available"&&p.availableQuantity>0?tr("متوفر","Available"):tr("غير متوفر","Unavailable")}</span></div>
          <div className="md-merchant-product-body"><small dir="ltr">{p.SKU}</small><h3>{p.title}</h3><span>{p.category?.name||"—"}</span><div className="md-merchant-product-facts"><strong>{typeof p.price==="number"?p.price.toLocaleString(lang):"—"}</strong><span>{tr("المتاح","Available")}: {p.availableQuantity}</span></div>
          {canEdit&&<Link className="md-studio-secondary" href={add+"?id="+encodeURIComponent(p.id)}><Edit3 size={15}/>{tr("تعديل المنتج","Edit product")}</Link>}</div></article>;
      })}</div>}
      {!catalog.loading&&result&&result.totalPages>1&&<div className="md-merchant-pagination"><button type="button" className="md-studio-secondary" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>{tr("السابق","Previous")}</button><span>{page} / {result.totalPages}</span><button type="button" className="md-studio-secondary" disabled={page>=result.totalPages} onClick={()=>setPage(p=>p+1)}>{tr("التالي","Next")}</button></div>}
    </section>
    <p className="md-merchant-footer">{tr("هذه بيانات HighStyle الفعلية. لا توجد مبيعات أو أرقام أرباح افتراضية، ولا نظام مخزون أو دفع منفصل.","Live HighStyle data. No fabricated sales or revenue, no separate stock or payment system.")}</p>
  </main>;
}
