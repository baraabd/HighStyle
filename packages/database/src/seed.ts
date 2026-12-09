import { config } from 'dotenv';
import { resolve } from 'node:path';
config({ path: resolve(__dirname, '../../../.env.maison.local'), override: false });
import { PrismaClient, Role, Gender, Fulfillment, GarmentCategory } from '@prisma/client';
const db = new PrismaClient();
const img = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=960&q=85`;
const products: Array<{slug:string; titleAr:string;subtitleAr:string;descriptionAr:string;brand:string;category:GarmentCategory;gender:Gender;fulfillment:Fulfillment;fabric:string;careNotes:string;priceUsd:string;depositPercent:number;leadDaysMin:number;leadDaysMax:number;heroImageUrl:string}> = [
  {slug:'noir-cape',titleAr:'كاب الصوف الملكي',subtitleAr:'قصّة معمارية بإيقاع هادئ',descriptionAr:'كاب مفصل بطابع معاصر بخامات صوف ممتازة.',brand:'MAISON DAMAS',category:'COATS',gender:'WOMEN',fulfillment:'READY_TO_SHIP',fabric:'صوف طبيعي',careNotes:'تنظيف جاف متخصص',priceUsd:'345.00',depositPercent:0,leadDaysMin:2,leadDaysMax:4,heroImageUrl:img('photo-1539109136881-3be0616acf4b')},
  {slug:'atelier-suit',titleAr:'بدلة أتولييه الكلاسيكية',subtitleAr:'تفصيل حسب المقاس',descriptionAr:'بدلة رسمية بخياطة حسب الطلب ولمسات يدوية.',brand:'ATELIER 01',category:'SUITS',gender:'MEN',fulfillment:'BESPOKE_TAILORED',fabric:'صوف إيطالي',careNotes:'تنظيف جاف، تخزين على علاقة',priceUsd:'580.00',depositPercent:35,leadDaysMin:18,leadDaysMax:28,heroImageUrl:img('photo-1591047139829-d91aecb6caea')},
  {slug:'silk-evening',titleAr:'فستان سهرة حريري',subtitleAr:'أناقة السهرات الخاصة',descriptionAr:'فستان سهرة حريري بمظهر انسيابي.',brand:'ÉTOILE',category:'EVENING',gender:'WOMEN',fulfillment:'ON_DEMAND_IMPORT',fabric:'حرير',careNotes:'تنظيف جاف ناعم',priceUsd:'790.00',depositPercent:30,leadDaysMin:14,leadDaysMax:24,heroImageUrl:img('photo-1566479179817-c0b5b4b4b1f0')},
  {slug:'linen-abaya',titleAr:'عباءة الكتّان المعاصرة',subtitleAr:'توازن بين التراث والبساطة',descriptionAr:'عباءة من الكتان بتفاصيل دقيقة.',brand:'DAMAS ATELIER',category:'ABAYAS',gender:'WOMEN',fulfillment:'BESPOKE_TAILORED',fabric:'كتان فاخر',careNotes:'غسيل يدوي بارد',priceUsd:'265.00',depositPercent:30,leadDaysMin:12,leadDaysMax:18,heroImageUrl:img('photo-1534528741775-53994a69daeb')},
  {slug:'tailored-blazer',titleAr:'بليزر المدينة',subtitleAr:'خياطة أوروبية بتوقيع عصري',descriptionAr:'بليزر معاصر للتنسيق اليومي والرسمي.',brand:'MAISON DAMAS',category:'BLAZERS',gender:'MEN',fulfillment:'READY_TO_SHIP',fabric:'صوف وكتان',careNotes:'تنظيف جاف متخصص',priceUsd:'320.00',depositPercent:0,leadDaysMin:2,leadDaysMax:5,heroImageUrl:img('photo-1598032895397-b9472444bf93')},
  {slug:'paris-trench',titleAr:'معطف ترنش باريس',subtitleAr:'قطع مختارة عبر خدمة التوريد',descriptionAr:'معطف مستورد حسب المواصفات وتوفر المورد.',brand:'CURATED EDITION',category:'COATS',gender:'WOMEN',fulfillment:'ON_DEMAND_IMPORT',fabric:'قطن مقاوم للرطوبة',careNotes:'حسب بطاقة العناية',priceUsd:'495.00',depositPercent:40,leadDaysMin:16,leadDaysMax:30,heroImageUrl:img('photo-1544022613-e87ca75a784a')},
  {slug:'silk-shirt',titleAr:'قميص الحرير المهيكل',subtitleAr:'تفصيل لأسلوبك الخاص',descriptionAr:'قميص حريري بتصميم حسب المقاسات.',brand:'ATELIER 01',category:'SHIRTS',gender:'UNISEX',fulfillment:'BESPOKE_TAILORED',fabric:'حرير ممزوج',careNotes:'غسيل لطيف',priceUsd:'190.00',depositPercent:30,leadDaysMin:10,leadDaysMax:18,heroImageUrl:img('photo-1598554747436-c9293d6a588f')},
  {slug:'leather-bag',titleAr:'حقيبة الجلد المنحوتة',subtitleAr:'إكسسوار يتجاوز المواسم',descriptionAr:'حقيبة جلدية مختارة عبر خدمة التوريد.',brand:'CURATED EDITION',category:'ACCESSORIES',gender:'UNISEX',fulfillment:'ON_DEMAND_IMPORT',fabric:'جلد طبيعي',careNotes:'تنظيف بقطعة قماش ناعمة',priceUsd:'425.00',depositPercent:30,leadDaysMin:14,leadDaysMax:25,heroImageUrl:img('photo-1584917865442-de89df76afd3')}
];
async function main() {
  const url = new URL(process.env.DATABASE_URL || '');
  if (process.env.NODE_ENV === 'production' || !['localhost','127.0.0.1','postgres'].includes(url.hostname) || !['/maison_local','/maison_test'].includes(url.pathname)) {
    throw new Error('Refusing to seed anything except an isolated local Maison database');
  }
  for (const p of products) await db.product.upsert({where:{slug:p.slug},update:p,create:p});
  for (const [email,role] of [[process.env.ADMIN_SEED_EMAIL,Role.ADMIN],[process.env.PROVIDER_SEED_EMAIL,Role.PROVIDER]] as const) {
    if (!email) continue;
    const user = await db.user.upsert({where:{email:email.toLowerCase()},update:{},create:{email:email.toLowerCase(),displayName:role===Role.ADMIN?'مدير المنصة':'مشغل الأتولييه',role}});
    await db.wallet.upsert({where:{userId:user.id},create:{userId:user.id},update:{}});
    console.log(`Seeded ${role} via OTP email ${user.email}`);
  }
  console.log(`Seeded ${products.length} curated products`);
}
main().finally(() => db.$disconnect());
