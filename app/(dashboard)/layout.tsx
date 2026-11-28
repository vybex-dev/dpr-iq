"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthContext } from "@/components/providers/AuthProvider";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { PageTransition } from "@/components/layout/PageTransition";
import { CommandPalette } from "@/components/command/CommandPalette";
import { ShortcutsModal } from "@/components/ui/ShortcutsModal";
import { AIAssistantDrawer } from "@/components/chat/AIAssistantDrawer";
import { Loader2 } from "lucide-react";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, loading } = useAuthContext();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [user, loading, router]);

  if (loading) {
    return (
      <div className="flex h-dvh items-center justify-center bg-canvas">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 rounded-2xl bg-surface border border-border shadow-card flex items-center justify-center">
            <Loader2 className="h-4.5 w-4.5 text-primary animate-spin" />
          </div>
          <p className="text-xs font-medium text-muted">Loading workspace…</p>
        </div>
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="flex h-dvh overflow-hidden bg-canvas">
      <Sidebar />
      <div className="relative flex flex-col flex-1 overflow-hidden">
        <Header />
        <main className="flex-1 overflow-y-auto px-6 py-7">
          <PageTransition>{children}</PageTransition>
        </main>
      </div>
      <CommandPalette />
      <ShortcutsModal />
      <AIAssistantDrawer />
    </div>
  );
}
