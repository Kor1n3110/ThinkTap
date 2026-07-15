import type { LucideIcon } from "lucide-react";

export default function StatsCard({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return <article className="rounded-2xl border border-white/18 bg-white/10 p-5 text-white transition duration-300 hover:-translate-y-1 hover:bg-white/16"><Icon className="mb-4 text-white/75" size={22} /><strong className="block text-3xl font-semibold text-white">{value}</strong><span className="mt-1 block text-sm text-white/70">{label}</span></article>;
}
