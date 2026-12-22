import { AppHeader } from "@/components/AppHeader";

export default function Loading() {
  return (
    <div className="komb-grade flex min-h-dvh flex-col text-ink">
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-4 py-6 lg:px-6" aria-busy="true">
        <div className="space-y-2">
          <div className="komb-skeleton h-7 w-56 rounded-xl" />
          <div className="komb-skeleton h-4 w-80 max-w-full rounded-lg" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="rounded-2xl border border-line bg-card p-4">
              <div className="komb-skeleton h-3 w-20 rounded" />
              <div className="komb-skeleton mt-2.5 h-7 w-14 rounded-lg" />
            </div>
          ))}
        </div>
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="rounded-2xl border border-line bg-card p-4">
              <div className="komb-skeleton h-4 w-48 rounded" />
              <div className="komb-skeleton mt-2 h-3 w-full rounded" />
              <div className="komb-skeleton mt-1.5 h-3 w-2/3 rounded" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
