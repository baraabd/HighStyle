import { useEffect, useRef, useState } from "react";
import { RefreshCw, Trash2 } from "react-feather";
import { useAppSelector } from "@/Redux/Hooks";

export type ImageFields = { images: (File | string)[]; deleteImages: string[] };
type Props<T extends ImageFields> = { formData: T; setFormData: React.Dispatch<React.SetStateAction<T>> };
const limit = 5;

function Preview({ image }: { image: File | string }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (typeof image === "string") return;
    const source = URL.createObjectURL(image);
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [image]);
  const src = typeof image === "string" ? image : url;
  return src ? <img src={src} width={110} height={138} alt="" style={{ objectFit: "cover" }} /> : null;
}

export default function CommonDropzone<T extends ImageFields>({ formData: { images }, setFormData }: Props<T>) {
  const input = useRef<HTMLInputElement>(null);
  const slot = useRef<number | null>(null);
  const [error, setError] = useState(false);
  const ar = useAppSelector(store => store.LangReducer.i18LangStatus === "ar");
  function pick(index: number | null) {
    if (!input.current) return;
    slot.current = index;
    input.current.multiple = index === null;
    input.current.click();
  }
  function change(index: number | null, files: File[]) {
    const invalid = images.length + files.length - Number(index !== null) > limit ||
      files.some(file => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || !file.size || file.size > 8 * 1024 * 1024);
    setError(invalid);
    if (invalid) return;
    setFormData(previous => {
      const updated = previous.images.slice();
      const [old] = updated.splice(index ?? updated.length, Number(index !== null), ...files);
      const deleteImages = typeof old === "string" ? [...previous.deleteImages, old] : previous.deleteImages;
      return { ...previous, images: updated, deleteImages };
    });
  }
  return <section className="md-image-upload" onDragOver={event => event.preventDefault()} onDrop={event => {
    event.preventDefault();
    change(null, Array.from(event.dataTransfer.files));
  }}>
    <input ref={input} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
      const files = Array.from(event.currentTarget.files ?? []);
      if (files.length) change(slot.current, files);
      event.currentTarget.value = "";
    }} />
    <button className="btn btn-light" type="button" disabled={images.length >= limit} onClick={() => pick(null)}>
      {ar ? "اختر صورًا أو اسحبها هنا" : "Choose images or drop them here"} · {images.length}/{limit}
    </button>
    <p>{ar ? "تُرفع الصور عند الحفظ فقط" : "Images are uploaded when you save."}</p>
    {error && <p role="alert">{ar ? "اختر حتى ٥ صور بحجم ٨ ميغابايت للصورة كحد أقصى" : "Choose up to 5 images of 8 MB each"} · JPEG / PNG / WebP</p>}
    <div className="d-flex flex-wrap gap-3">
      {images.map((image, index) => <div key={index}>
        <Preview image={image} />
        <div>
          <button type="button" className="btn" aria-label={(ar ? "استبدال الصورة " : "Replace image ") + (index + 1)}
            onClick={() => pick(index)}><RefreshCw size={17} /></button>
          <button type="button" className="btn" aria-label={(ar ? "إزالة الصورة " : "Remove image ") + (index + 1)}
            onClick={() => change(index, [])}><Trash2 size={17} /></button>
        </div>
      </div>)}
    </div>
  </section>;
}
