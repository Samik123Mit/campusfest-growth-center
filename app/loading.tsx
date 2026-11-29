// Shown while a page's data loads: the page's shape in grey, no spinner.
export default function Loading() {
  const bar = "animate-pulse rounded-md bg-line-2";
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className={`${bar} h-9 w-2/3 max-w-xl`} />
      <div className={`${bar} mt-5 h-16 w-full`} />
      <div className={`${bar} mt-12 h-6 w-48`} />
      <div className="mt-6 grid gap-6 sm:grid-cols-3">
        {[0, 1, 2].map((i) => <div key={i} className={`${bar} h-24`} />)}
      </div>
      <div className={`${bar} mt-12 h-64 w-full`} />
    </div>
  );
}
