import Link from "next/link";
import type { ComponentProps } from "react";

// Routes pass through live maintenance and session checks. Viewport prefetches
// pay for those checks even when Next can only return a partial dynamic route.
export default function AppLink(props: ComponentProps<typeof Link>) {
  return <Link prefetch={false} {...props} />;
}
