export function SetupNotice() {
  return (
    <div className="flex min-h-full items-center justify-center bg-surface px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 text-sm leading-5 text-ink-2">
        <h1 className="mb-2 text-base font-bold text-ink">Supabase is not configured</h1>
        <p>
          Copy <code>.env.example</code> to <code>.env</code> at the repo root and set{" "}
          <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, then restart the
          dev server.
        </p>
      </div>
    </div>
  );
}
