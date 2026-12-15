import { RouteLoading } from "@/components/loading/route-loading";
import { ProfileSkeleton } from "@/components/ui/skeletons";

export default function Loading() {
  return <RouteLoading label="Loading page"><ProfileSkeleton /></RouteLoading>;
}
