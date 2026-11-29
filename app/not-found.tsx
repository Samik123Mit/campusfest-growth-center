import Link from "next/link";

export default function NotFound() {
  return (
    <div className="max-w-xl">
      <h1 className="text-xl font-semibold">That page or campaign does not exist</h1>
      <p className="mt-2 text-sm text-ink-2">Campaign pages exist for the seven 2025 channels, C01 to C07.</p>
      <Link href="/campaigns" className="mt-4 inline-block text-sm font-medium text-accent underline-offset-4 hover:underline">See all channels</Link>
    </div>
  );
}
