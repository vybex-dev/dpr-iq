export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative min-h-dvh flex items-center justify-center bg-canvas">
      <div className="w-full">{children}</div>
    </div>
  );
}
