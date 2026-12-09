import { LoadingState } from "@/components/states";

// In a route group so this Suspense boundary does not wrap the other pages: /hr/* must answer 403
// before any streaming starts.
export default function Loading() {
  return <LoadingState />;
}
