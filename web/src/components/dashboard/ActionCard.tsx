import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { motion } from "framer-motion";

type Props = { title: string; description: string; icon: LucideIcon; children: ReactNode; delay?: number };

export default function ActionCard({ title, description, icon: Icon, children, delay = 0 }: Props) {
  return <motion.article className="dashboard-glass rounded-[1.75rem] p-6 text-white sm:p-7" initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ delay }} whileHover={{ y: -4, scale: 1.01 }}>
    <span className="mb-5 grid size-12 place-items-center rounded-2xl bg-white/18"><Icon size={24} /></span><h2 className="text-xl font-semibold text-white">{title}</h2><p className="mt-2 min-h-12 text-sm leading-6 text-white/75">{description}</p><div className="mt-5">{children}</div>
  </motion.article>;
}
