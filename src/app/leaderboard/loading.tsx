import { RouteLoading } from "@/components/loading/route-loading";
import { TableSkeleton } from "@/components/ui/skeletons";

export default function Loading() {
  return <RouteLoading label="Loading page"><TableSkeleton rows={10} /></RouteLoading>;
}
