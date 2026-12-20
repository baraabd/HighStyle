import type { CSSProperties } from "react";

type Props = {
  size?: "sm";
  color?: "light";
  style?: CSSProperties;
};

export default function Spinner({ size, color, style }: Props) {
  const classes = ["spinner-border", size && "spinner-border-sm", color && "text-light"];
  return (
    <span role="status" className={classes.filter(Boolean).join(" ")} style={style}>
      <span className="visually-hidden">Loading...</span>
    </span>
  );
}
