"use client";

import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { Reader } from "@/components/reader";

export function AppFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const showReader = pathname === "/read" || pathname === "/";
  const [keepReader, setKeepReader] = useState(showReader);
  if (showReader && !keepReader) {
    setKeepReader(true);
  }

  useEffect(() => {
    document.documentElement.classList.toggle("reader-open", showReader);
    return () => document.documentElement.classList.remove("reader-open");
  }, [showReader]);

  return (
    <>
      {keepReader ? (
        <div hidden={!showReader}>
          <Suspense fallback={<p className="reader-loading">Loading reader…</p>}>
            <Reader />
          </Suspense>
        </div>
      ) : null}
      {showReader ? null : children}
    </>
  );
}
