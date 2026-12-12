import React from "react";
import LocalLink from "../../LocalLink";
// Editorial entries must be supplied by a real content source, not a fictional API.
export default function BlogSection({ articles = [], sectionClass = "hs-container" }) {
  return <section className={sectionClass} aria-label="HighStyle journal"><h2>HighStyle Journal</h2>
    {articles.length === 0 ? <p>لا توجد مقالات منشورة حاليًا. No articles have been published.</p> : articles.filter(article => typeof article.href === "string" && /^\/(?!\/)/.test(article.href) && !article.href.includes("\\")).map(article => <article key={article.href}><h3><LocalLink href={article.href}>{article.title}</LocalLink></h3><p>{article.description}</p></article>)}
  </section>;
}
