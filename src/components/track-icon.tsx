import { Code2, Cpu, Database, LayoutTemplate, Network, Share2, Sparkles, Terminal, type LucideProps } from "lucide-react";
import type { TrackIcon as Name } from "@/content/types";

const ICONS = { cpu: Cpu, terminal: Terminal, database: Database, network: Network, share: Share2, layout: LayoutTemplate, code: Code2, sparkles: Sparkles };

export function TrackIcon({ name, ...props }: { name: Name } & LucideProps) {
  const Icon = ICONS[name] ?? Code2;
  return <Icon aria-hidden strokeWidth={1.75} {...props} />;
}
