import { Fragment } from "react";
import { cartQuantity, type CartItem } from "../../GraphQL/Queries/cartQueries";
import LocalLink from "../LocalLink";
import Icon from "../storefront/Icon";
import { formatMoney, imageSource } from "../storefront/commerce";
import useStoreText from "../storefront/useStoreText";
import { deliveryGroups } from "./bag";
import styles from "./bag.module.css";

type Props = {
  items: CartItem[];
  enhanced: boolean;
  locked: boolean;
  onChange: (item: CartItem, quantity: number) => void;
};

export default function BagLines({ items, enhanced, locked, onChange }: Props) {
  const { text, locale } = useStoreText();
  const ar = locale === "ar";
  const groups = deliveryGroups(items, enhanced);
  const split = groups.filter(row => row.group !== null && row.group > 0).length > 1;
  return <div className="hs-card hs-cart-items">
    <div className="hs-card-heading">
      <h2>{text("bag")}</h2><span>{cartQuantity(items)} {text("items")}</span>
    </div>
    {split && <p className={styles.explanation}>
      {ar ? "تأتي القطع من مورّدين مختلفين، وقد تصل في أيام مختلفة. لا تُضاف تكلفة لفصل الشحنات."
        : "Items from different suppliers may arrive on separate days. Splitting adds no shipping fee."}
    </p>}
    {groups.map(({ group, products }) => <Fragment key={group ?? "bag"}>
      {group !== null && <h3 className={styles.group}>
        <Icon name="box" size={18} />
        {group === 0 ? (ar ? "منتجات رقمية · بلا شحن" : "Digital items · No shipping")
          : (ar ? "مجموعة الشحن " : "Delivery group ") + group}
        <span>{formatMoney(products.reduce((sum, item) => sum + item.totalAmount, 0), locale)}</span>
      </h3>}
      {products.map(item => {
        const path = "/product-details/" + item.ProductID;
        return <article className="hs-cart-item" key={item._id}>
          <LocalLink href={path} className="hs-cart-image">
            <img src={imageSource(item.image)} alt={item.title} width="112" height="140" />
          </LocalLink>
          <div className="hs-cart-item-details">
            <h3><LocalLink href={path}>{item.title}</LocalLink></h3>
            {(item.size || item.color) && <p>{[item.size, item.color].filter(Boolean).join(" / ")}</p>}
            <span className="hs-unit-price">{formatMoney(item.price, locale)}</span>
            <div className="hs-cart-item-controls">
              <div className="hs-quantity">
                <button type="button" aria-label={text("decrease") + ": " + item.title}
                  disabled={locked || item.quantity <= 1} onClick={() => onChange(item, item.quantity - 1)}>
                  <Icon name="minus" size={16} />
                </button>
                <output aria-label={text("quantity") + ": " + item.title}>{item.quantity}</output>
                <button type="button" aria-label={text("increase") + ": " + item.title}
                  disabled={locked || item.quantity >= 99} onClick={() => onChange(item, item.quantity + 1)}>
                  <Icon name="plus" size={16} />
                </button>
              </div>
              <button type="button" className="hs-remove" aria-label={text("remove") + ": " + item.title}
                disabled={locked} onClick={() => onChange(item, 0)}>
                <Icon name="remove" size={17} /><span>{text("remove")}</span>
              </button>
            </div>
          </div>
          <strong className="hs-line-total">{formatMoney(item.totalAmount, locale)}</strong>
        </article>;
      })}
    </Fragment>)}
    <p className="hs-small hs-stock-note"><Icon name="info" size={17} />{text("latestPrice")}</p>
  </div>;
}
