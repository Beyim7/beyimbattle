import { RouteLoading } from "@/components/loading/route-loading";
import { WalletSkeleton } from "@/components/ui/skeletons";

export default function Loading() {
  return <RouteLoading label="Loading page"><WalletSkeleton /></RouteLoading>;
}
