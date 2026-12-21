import { useState } from "react";

export default function ProductDetailSlider({ data, title }: { data?: string[] | null; title: string }) {
  const [selected, setSelected] = useState(0);
  const images = data?.filter(url => /^(?:\/(?:assets|uploads)\/|https?:\/\/)/.test(url)) ?? [];
  return <div className="col-xl-4">
    <img referrerPolicy="no-referrer" alt={title} className="img-fluid" width={560} height={700} style={{ aspectRatio: "4/5", objectFit: "contain" }}
      src={images[selected] ?? "/assets/images/download.png"} />
    <div className="d-flex flex-wrap gap-2 mt-3">{images.map((image, index) =>
      <button key={image + index} type="button" aria-pressed={selected === index} className={"btn p-1 " + (selected === index ? "border-dark" : "")}
        onClick={() => setSelected(index)}>
        <img referrerPolicy="no-referrer" src={image} alt={title + " " + (index + 1)} width={56} height={70} style={{ objectFit: "cover" }} />
      </button>)}</div>
  </div>;
}
