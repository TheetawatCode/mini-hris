"use client";

import { ErrorState } from "@/components/error-state";

// Catches failures above the app shell, e.g. the database being down while the layout loads.
export default function Error(props: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto max-w-(--content-max) p-(--space-6)">
      <ErrorState {...props} />
    </main>
  );
}
