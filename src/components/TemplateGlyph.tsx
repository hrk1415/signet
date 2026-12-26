import { AtSign, Code2, MessageSquare } from "lucide-react";
import type { TemplateSlug } from "../lib/types";

const ICONS = {
  x: AtSign,
  github: Code2,
  hackernews: MessageSquare,
} as const;

interface TemplateGlyphProps {
  slug: TemplateSlug;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function TemplateGlyph({ slug, size = "md", className = "" }: TemplateGlyphProps) {
  const Icon = ICONS[slug];
  return (
    <span className={`glyph glyph-${slug} glyph-${size} ${className}`.trim()} aria-hidden="true">
      <Icon strokeWidth={1.8} />
    </span>
  );
}
