/** Pure rules used by the editor, storefront and the atomic publication path. */
export type PageCopy = {
  titleAr: string;
  titleEn: string;
  storyAr: string;
  storyEn: string;
};

export type PageEdit = PageCopy & {
  cover: number;
  discount: number;
  revision: number;
};

export function orderedPhotos(photos: readonly string[], cover: number): string[] {
  const first = photos[cover];
  if (cover === 0 || first === undefined) return [...photos];
  return [first, ...photos.filter((_, position) => position !== cover)];
}

export function validEdit(edit: PageEdit, photoCount: number): boolean {
  const validText = (value: string, limit: number) => typeof value === "string" && value.length <= limit;
  return Number.isSafeInteger(edit.revision) && edit.revision >= 0 &&
    Number.isInteger(edit.cover) && edit.cover >= 0 && edit.cover < Math.max(1, photoCount) &&
    Number.isFinite(edit.discount) && edit.discount >= 0 && edit.discount <= 100 &&
    validText(edit.titleAr, 160) && validText(edit.titleEn, 160) &&
    validText(edit.storyAr, 4000) && validText(edit.storyEn, 4000);
}

export function cleanCopy({ titleAr, titleEn, storyAr, storyEn }: PageCopy): PageCopy {
  return {
    titleAr: titleAr.trim(), titleEn: titleEn.trim(),
    storyAr: storyAr.trim(), storyEn: storyEn.trim(),
  };
}

type DisplayItem = { title: string; description: string | null; pageCopy?: PageCopy | null };

export function localizePage<T extends DisplayItem>(item: T, locale: string): T {
  const copy = item.pageCopy;
  if (!copy || (locale !== "ar" && locale !== "en")) return item;
  const arabic = locale === "ar";
  return {
    ...item,
    title: (arabic ? copy.titleAr : copy.titleEn) || item.title,
    description: (arabic ? copy.storyAr : copy.storyEn) || item.description,
  };
}
