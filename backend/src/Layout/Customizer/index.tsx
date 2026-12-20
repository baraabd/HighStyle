"use client";
import { useState } from "react";

const Customizer = () => {
  const initialState = {
    divName: "RTL",
  };

  const [side, setSide] = useState(initialState);

  const ChangeRtl = (divName: string) => {
    if (divName === "RTL") {
      document.body.classList.add("rtl");
      setSide({ divName: "LTR" });
    } else {
      document.body.classList.remove("rtl");
      setSide({ divName: "RTL" });
    }
  };
  return (
    <button className="btn btn-light custom-theme" type="button" onClick={() => ChangeRtl(side.divName)}>
      {side.divName}
    </button>
  );
};

export default Customizer;
