import Link from "next/link";

// Next.js's own 404 page uses inline styles, which the security policy blocks.
export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-5 py-16 sm:py-24">
      <h1 className="text-3xl font-bold tracking-tight">Page not found</h1>
      <p className="mt-4 text-lg">
        <Link href="/" className="text-chalk underline underline-offset-4">
          Go to the JATA home page
        </Link>
      </p>
    </main>
  );
}
