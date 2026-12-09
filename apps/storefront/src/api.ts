import axios from 'axios';
export const api = axios.create({ baseURL: '/api/v1', withCredentials: true, withXSRFToken: true, xsrfCookieName: 'csrf_token', xsrfHeaderName: 'x-csrf-token', timeout: 18000 });
let refreshing: Promise<unknown> | null = null;
api.interceptors.response.use(r => r, async error => {
  const original = error.config;
  if (error.response?.status === 401 && original && !original._retried && !/\/iam\/(otp|refresh|highstyle)/.test(original.url)) {
    original._retried = true;
    try {
      refreshing ||= api.post('/iam/refresh').finally(() => { refreshing = null; });
      await refreshing;
      return api(original);
    } catch { /* caller displays sign-in prompt */ }
  }
  return Promise.reject(error);
});
export function errorText(error: unknown) {
  if (axios.isAxiosError(error)) {
    const msg = error.response?.data?.message;
    return typeof msg === 'string' ? msg : Array.isArray(msg) ? msg.join('، ') : 'تعذّر إتمام الطلب. تحقق من البيانات أو الاتصال.';
  }
  return 'حدث خطأ غير متوقع';
}
export interface Product {
  id:string;slug:string;titleAr:string;subtitleAr:string;descriptionAr:string;brand:string;category:string;gender:'WOMEN'|'MEN'|'UNISEX';fulfillment:'READY_TO_SHIP'|'ON_DEMAND_IMPORT'|'BESPOKE_TAILORED';fabric:string;careNotes:string;priceUsd:string;depositPercent:number;leadDaysMin:number;leadDaysMax:number;heroImageUrl:string;inStock:boolean;
}
export interface Quote {id:string;priceUsd:string;depositPercent:number;estimatedDays:number;notes:string;status:string;provider?:{displayName:string}}
export interface MaisonRequest {id:string;title:string;description:string;status:string;governorate:string;createdAt:string;quotes:Quote[];acceptedQuoteId?:string;escrow?:{amountUsd:string;status:string};dispute?:{id:string;status:string;reason:string};product?:Product}
export interface MaisonUser {id:string;displayName:string;email:string;role:'CUSTOMER'|'ADMIN'|'PROVIDER';phone?:string|null;whatsappOptIn?:boolean}
export interface Wallet {availableUsd:string;escrowUsd:string;transactions:Array<{id:string;type:string;amountUsd:string;createdAt:string}>}
export const money = (x:string|number) => new Intl.NumberFormat('ar-SY',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(Number(x));
export const fulfillmentArabic: Record<string,string> = { READY_TO_SHIP:'جاهز للشحن',ON_DEMAND_IMPORT:'توريد عالمي',BESPOKE_TAILORED:'تفصيل خاص' };
export const categoryArabic: Record<string,string> = { COATS:'المعاطف',SUITS:'البدلات',EVENING:'ملابس السهرة',ABAYAS:'العباءات',BLAZERS:'البليزر',DRESSES:'الفساتين',ACCESSORIES:'الإكسسوارات',SHIRTS:'القمصان',OTHER:'أخرى' };
export const statusArabic: Record<string,string> = {SUBMITTED:'بانتظار عروض الأسعار',QUOTED:'عروض أسعار متاحة',AWAITING_DEPOSIT:'بانتظار حجز العربون',IN_PROGRESS:'قيد التنفيذ',QC_PENDING:'فحص الجودة',SHIPPED:'في الشحن',DELIVERED:'تم التسليم',DISPUTED:'قيد النزاع',CANCELLED:'ملغي'};
