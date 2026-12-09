"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@apollo/client";
import { GET_MERCHANT_PHYSICAL_PRODUCTS } from "@/GraphQL/Queries/maisonMerchantQueries";
import { useAppSelector } from "@/Redux/Hooks";

type Entry = { id:string; title:string; SKU?:string|null; price?:number|null; stockQuantity?:number|null; status?:string|null; category?:{name?:string|null}|null };
type Filter = "all"|"available"|"low"|"unavailable";

export default function CatalogStudio(){
  const { i18LangStatus }=useAppSelector(store=>store.LangReducer);
  const lang=i18LangStatus==="ar"?"ar":"en";
  const ar=lang==="ar";
  const [filter,setFilter]=useState<Filter>("all");
  const [query,setQuery]=useState("");
  const {data,loading,error,refetch}=useQuery(GET_MERCHANT_PHYSICAL_PRODUCTS,{fetchPolicy:"cache-and-network",variables:{pagination:{page:1,limit:100}}});
  const products:Entry[]=data?.merchantPhysicalProducts?.products||[];
  const totals=useMemo(()=>({
    all:products.length,
    available:products.filter(p=>p.status==="Available"&&Number(p.stockQuantity||0)>0).length,
    low:products.filter(p=>p.status==="Available"&&Number(p.stockQuantity||0)>0&&Number(p.stockQuantity||0)<=5).length,
    unavailable:products.filter(p=>p.status!=="Available"||Number(p.stockQuantity||0)<=0).length
  }),[products]);
  const items=useMemo(()=>products.filter(p=>{
    const qty=Number(p.stockQuantity||0);
    if(filter==="available"&&!(p.status==="Available"&&qty>0))return false;
    if(filter==="low"&&!(p.status==="Available"&&qty>0&&qty<=5))return false;
    if(filter==="unavailable"&&!(p.status!=="Available"||qty<=0))return false;
    const search=query.trim().toLowerCase();
    return !search||[p.title,p.SKU,p.category?.name].filter(Boolean).join(" ").toLowerCase().includes(search);
  }),[filter,products,query]);
  const t=ar
    ?{title:"استديو إدارة الكتالوج",intro:"مساحة عمل لإدارة المنتجات الحالية ومتابعة حالة المخزون.",add:"إضافة منتج يدويًا",list:"قائمة المنتجات",search:"البحث باسم المنتج أو SKU",reload:"تحديث",all:"المنتجات المعروضة",available:"متوفر",low:"مخزون منخفض",unavailable:"غير متوفر",product:"اسم المنتج",sku:"SKU",category:"الفئة",stock:"المخزون",price:"السعر",status:"الحالة",edit:"تعديل",empty:"لا توجد منتجات مطابقة",loading:"تحميل المنتجات…",fail:"تعذر تحميل بيانات المنتجات",warning:"إحصائيات هذه الشاشة خاصة بالمنتجات التي أعادتها قائمة GraphQL الحالية. مبيعات كل تاجر والربحية وتوزيع المخزون لكل مقاس تحتاج بيانات موثقة وصلاحيات منفصلة قبل تفعيلها."}
    :{title:"Catalog Studio",intro:"A merchandising workspace for the existing HighStyle catalog and stock.",add:"Add product manually",list:"View all products",search:"Search title or SKU",reload:"Refresh",all:"Loaded products",available:"Available",low:"Low stock",unavailable:"Unavailable",product:"Product",sku:"SKU",category:"Category",stock:"Stock",price:"Price",status:"Status",edit:"Edit",empty:"No matching products",loading:"Loading products…",fail:"Could not load products",warning:"Metrics reflect the current GraphQL page. Merchant-specific sales, revenue and per-size inventory require verified tenant-scoped data and backend authorization before activation."};
  const cards:[Filter,string,number][]=[["all",t.all,totals.all],["available",t.available,totals.available],["low",t.low,totals.low],["unavailable",t.unavailable,totals.unavailable]];
  return <main className="md-studio" dir={ar?"rtl":"ltr"}>
    <header className="md-studio-intro">
      <div><span className="md-studio-kicker">HIGHSTYLE / THE MERCHANDISE EDIT</span><h1>{t.title}</h1><p>{t.intro}</p></div>
      <nav className="md-studio-actions" aria-label={t.title}>
        <Link className="md-studio-primary" href={"/"+lang+"/products/physical/add-product"}>{t.add}</Link>
        <Link className="md-studio-secondary" href={"/"+lang+"/products/physical/product-list"}>{t.list}</Link>
      </nav>
    </header>
    <div className="md-studio-kpis" aria-label={t.title}>
      {cards.map(([key,label,count])=><button key={key} type="button" className="md-studio-kpi" aria-pressed={filter===key} onClick={()=>setFilter(key)}>
        <span>{label}</span><strong>{loading&&!data?"—":count}</strong><small>{ar?"عرض التفاصيل":"View products"}</small>
      </button>)}
    </div>
    <div className="md-studio-warning">{t.warning}</div>
    <section className="md-studio-panel" aria-label={t.list}>
      <div className="md-studio-toolbar"><h2>{t.list}</h2><div className="md-studio-actions">
        <input type="search" className="md-studio-search" placeholder={t.search} aria-label={t.search} value={query} onChange={e=>setQuery(e.target.value)}/>
        <button type="button" className="md-studio-secondary" onClick={()=>refetch()}>{t.reload}</button>
      </div></div>
      {error&&<p role="alert">{t.fail}</p>}
      {loading&&!data?<p role="status">{t.loading}</p>:items.length===0?<p className="md-studio-empty">{t.empty}</p>:
        <div className="md-studio-table-scroll"><table className="md-studio-table">
          <thead><tr><th scope="col">{t.product}</th><th scope="col">{t.sku}</th><th scope="col">{t.category}</th><th scope="col">{t.stock}</th><th scope="col">{t.price}</th><th scope="col">{t.status}</th><th scope="col">{t.edit}</th></tr></thead>
          <tbody>{items.map(p=><tr key={p.id}><td><strong>{p.title}</strong></td><td dir="ltr">{p.SKU||"—"}</td><td>{p.category?.name||"—"}</td><td>{Number(p.stockQuantity||0)}</td><td>{typeof p.price==="number"?p.price.toLocaleString(lang):"—"}</td><td><span className={"md-studio-status "+(p.status==="Available"&&Number(p.stockQuantity||0)>0?"is-available":"")}>{p.status||"—"}</span></td><td><Link className="md-studio-secondary" href={"/"+lang+"/products/physical/add-product?id="+encodeURIComponent(p.id)}>{t.edit}</Link></td></tr>)}</tbody>
        </table></div>}
    </section>
  </main>;
}
