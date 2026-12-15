import { RouteLoading } from "@/components/loading/route-loading";
import { DetailSkeleton } from "@/components/ui/skeletons";

export default function Loading() {
  return <RouteLoading label="Loading page"><DetailSkeleton /></RouteLoading>;
}
