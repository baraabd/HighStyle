import type { ComponentProps } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { localizedPath } from "./storefront/commerce";

type LocalProps = Omit<ComponentProps<typeof Link>, "href"> & { href?: string };

export default function LocalLink({ href = "/", children, ...props }: LocalProps) {
  const router = useRouter();
  return <Link href={localizedPath(href, router.query.lng)} {...props}>{children}</Link>;
}
