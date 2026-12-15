import { RouteLoading } from "@/components/loading/route-loading";
import { PublicPageSkeleton } from "@/components/ui/skeletons";

export default function Loading() {
  return <RouteLoading label="Loading page"><PublicPageSkeleton /></RouteLoading>;
}
