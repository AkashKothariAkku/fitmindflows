import type { Branch, Program } from "@/lib/types";
export const branchOpts = (b: Branch[]) => b.map((x) => ({ id: x.id, label: x.name }));
export const programOpts = (p: Program[]) => p.map((x) => ({ id: x.id, label: x.title }));
