import Link from "next/link";

export function SiteHeader({ current }: { current?: "about" }) {
  return (
    <header className="site-header" data-testid="site-header">
      <Link className="product-link" href="/read">
        <span className="product-mark" aria-hidden="true">
          S
        </span>
        <span>Side-by-Side Bible</span>
      </Link>
      <nav aria-label="Site">
        <Link
          href="/about"
          aria-current={current === "about" ? "page" : undefined}
          prefetch={false}
        >
          About
        </Link>
      </nav>
    </header>
  );
}
