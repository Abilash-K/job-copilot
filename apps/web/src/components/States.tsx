export const Loading = () => <p className="mx-4 mt-6 text-sm text-ink-3 md:mx-6">Loading…</p>;
export const ErrorNote = ({ error }: { error: unknown }) => (
  <p
    role="alert"
    className="mx-4 mt-6 rounded-kit bg-[#ffe2e5] p-4 text-sm text-error-dark md:mx-6"
  >
    {(error as Error)?.message ?? "Something went wrong"}
  </p>
);
