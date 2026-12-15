import { RouteLoading } from "@/components/loading/route-loading";
import { DashboardSkeleton } from "@/components/ui/skeletons";

export default function Loading() {
  return <RouteLoading label="Loading page"><DashboardSkeleton /></RouteLoading>;
}
