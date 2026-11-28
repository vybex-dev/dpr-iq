"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ValidationPanel } from "@/components/validation/ValidationPanel";

export default function ProjectValidationPage() {
  const params = useParams<{ id: string }>();

  return (
    <div className="max-w-7xl mx-auto space-y-4 animate-fade-in">
      <Link
        href={`/projects/${params.id}`}
        className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Project Overview
      </Link>
      <ValidationPanel initialProjectId={params.id} />
    </div>
  );
}
