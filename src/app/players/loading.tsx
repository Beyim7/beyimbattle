import { RouteLoading } from "@/components/loading/route-loading";
import { ListingSkeleton } from "@/components/ui/skeletons";

export default function Loading() {
  return <RouteLoading label="Loading page"><ListingSkeleton rows={8} /></RouteLoading>;
}
