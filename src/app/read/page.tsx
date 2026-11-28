import { Suspense } from "react";

import { Reader } from "@/components/reader";

export default function ReadPage() {
  return (
    <Suspense fallback={<p className="reader-loading">Loading reader…</p>}>
      <Reader />
    </Suspense>
  );
}
