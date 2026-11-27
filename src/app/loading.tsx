export default function Loading() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-surface">
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-border border-t-primary" />
        Loading your drive…
      </div>
    </div>
  );
}
