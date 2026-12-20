import path from "node:path";
import type { NextConfig } from "next";

// The former Pages Router contained standalone entries for visual variants.
// Keep bookmarked URLs and query strings without building duplicate pages.
const aliases = [
  ["shop/:view(full_width|left_sidebar|list_view|metro|no_sidebar|right_sidebar|sidebar_popup|six_grid|three_grid)", "shop"],
  ["shop/common/:view(Popupsidebr|brand|category|color|filter|newProduct|price|productList|size)", "shop"],
  ["layouts/Fashion/Components/:view(Banner|Collection-Banner|MasterBanner|MasterParallaxBanner|Parallax)", "shop"],
  ["page/:view(lookbook|search)", "shop"],
  ["page/vendor/vendor-profile", "shop"],
  ["page/vendor/common/profile", "shop"],
  ["product-details/common/product_section", "shop"],
  ["product-details/product/:view(3_col_Bottom_page|3_col_left_page|3_col_right_page|4_image_page|ImageSwatchPage|accordian_page|bundle_page|imageOutsidePage|leftImagePage|leftSidebarPage|noSidebarPage|rightImagePage|rightSidebarPage|sticky_page|verticalTabPage)", "product-details"],
  ["product-details/common/:view(accordian_exple|detail-box|detail-price|detailPage|filter|image-zoom|master_social|product-tab|service|swatch-detail-price|vertical-product-tab)", "product-details"],
  ["product-details/:view(3_col_bottom|3_col_left|3_col_right|4_image|accordian|bundle_product|image_swatch|no-sidebar|right_sidebar|sticky|thumbnail_left|thumbnail_outside|thumbnail_right|vertical_tab)", "product-details"],
  ["page/account/common/:view(cart-page|cardElement)", "page/account/cart"],
  ["page/account/common/profile-page", "page/account/profile"],
  ["page/account/common/wishlist-page", "page/account/wishlist"],
  ["page/account/common/ordersPage", "page/account/orders"],
  ["page/account/login-auth", "page/account/login"],
  ["page/account/dashboard", "page/account/profile"],
  ["page/compare-2", "page/compare"],
  ["page/vendor/common/become", "page/vendor/become-vendor"],
  ["page/typography", "page/site-map"],
].map(([source, destination]) => ({ source: `/:lng/${source}`, destination: `/:lng/${destination}` }));

const config: NextConfig = {
  // Bind even absent public settings at build time. Otherwise the SSR header
  // can read values added at startup that the compiled browser never received.
  env: {
    NEXT_PUBLIC_MERCHANT_ORIGIN: process.env.NEXT_PUBLIC_MERCHANT_ORIGIN ?? "",
    NEXT_PUBLIC_PAYMENT_MODE: process.env.NEXT_PUBLIC_PAYMENT_MODE ?? "disabled",
    NEXT_PUBLIC_MAISON_ROLLOUT: process.env.NEXT_PUBLIC_MAISON_ROLLOUT ?? "0",
    NEXT_PUBLIC_GULF_ENABLED: process.env.NEXT_PUBLIC_GULF_ENABLED ?? "false",
    NEXT_PUBLIC_CHECKOUT_ENABLED: process.env.NEXT_PUBLIC_CHECKOUT_ENABLED ?? "false",
  },
  outputFileTracingRoot: path.resolve(typeof __dirname === "string" ? __dirname : process.cwd(), ".."),
  // Compile the dependency-free pricing rules shared with the API.
  experimental: { externalDir: true },
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [{
      source: "/assets/models/:name([a-zA-Z0-9_-]+).usdz",
      headers: [{ key: "Content-Type", value: "model/vnd.usdz+zip" }],
    }];
  },
  async rewrites() {
    const value = process.env.API_ORIGIN || process.env.NEXT_PUBLIC_API_KEY;
    if (!value) return aliases;
    const origin = new URL(value);
    if (origin.origin !== value || !["https:", "http:"].includes(origin.protocol) || origin.username || origin.password) {
      throw new Error("API_ORIGIN must be an HTTP(S) origin");
    }
    return [
      { source: "/api/graphql", destination: `${origin.origin}/graphql` },
      { source: "/api/buyer-insights/:id", destination: `${origin.origin}/buyer-insights/:id` },
      ...["passkeys", "account", "checkout-context", "storefront/cart"].map(endpoint => ({
        source: `/api/${endpoint}/:path*`, destination: `${origin.origin}/${endpoint}/:path*`,
      })),
      { source: "/api/release", destination: `${origin.origin}/health/release` },
      { source: "/uploads/:path*", destination: `${origin.origin}/uploads/:path*` },
      ...aliases,
    ];
  },
};

export default config;
