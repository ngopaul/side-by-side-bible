import { redirect } from "next/navigation";

import { DEFAULT_COLUMNS, readerHref } from "@/lib/reader/columns";

export default function Home() {
  redirect(readerHref(DEFAULT_COLUMNS));
}
