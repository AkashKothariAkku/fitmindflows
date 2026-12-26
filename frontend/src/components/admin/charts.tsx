"use client";
/* All recharts usage lives here so it can be code-split with next/dynamic. */
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Row } from "@/lib/admin/api";
import { inr } from "@/lib/admin/util";

const tip = { contentStyle: { background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12 }, labelStyle: { color: "var(--fg)" } };
const axis = { stroke: "var(--muted)", fontSize: 11, tickLine: false, axisLine: false } as const;

export function ReportChart({ kind, data, xKey, yKeys, colors }: { kind: "line" | "bar"; data: Row[]; xKey: string; yKeys: string[]; colors: string[] }) {
  return (
    <ResponsiveContainer>
      {kind === "line"
        ? <LineChart data={data}><CartesianGrid stroke="var(--line)" vertical={false} /><XAxis dataKey={xKey} {...axis} /><YAxis {...axis} width={48} /><Tooltip {...tip} />{yKeys.map((k, i) => <Line key={k} dataKey={k} stroke={colors[i]} strokeWidth={2} dot={false} />)}</LineChart>
        : <BarChart data={data}><CartesianGrid stroke="var(--line)" vertical={false} /><XAxis dataKey={xKey} {...axis} /><YAxis {...axis} width={48} /><Tooltip {...tip} cursor={{ fill: "var(--hover)" }} />{yKeys.map((k, i) => <Bar key={k} dataKey={k} fill={colors[i]} radius={[4, 4, 0, 0]} />)}</BarChart>}
    </ResponsiveContainer>
  );
}

export function RevenueChart({ data }: { data: { k: string; v: number }[] }) {
  return (
    <ResponsiveContainer><AreaChart data={data}>
      <defs><linearGradient id="rv" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f99c00" stopOpacity={0.45} /><stop offset="100%" stopColor="#f99c00" stopOpacity={0} /></linearGradient></defs>
      <CartesianGrid stroke="var(--line)" vertical={false} /><XAxis dataKey="k" {...axis} /><YAxis {...axis} width={48} tickFormatter={(v) => (v >= 1000 ? `${v / 1000}k` : v)} />
      <Tooltip {...tip} formatter={(v) => [inr(v as number), "Revenue"]} /><Area type="monotone" dataKey="v" stroke="#f99c00" strokeWidth={2} fill="url(#rv)" /></AreaChart></ResponsiveContainer>
  );
}

export function CheckinsChart({ data }: { data: { k: string; v: number }[] }) {
  return (
    <ResponsiveContainer><BarChart data={data}><CartesianGrid stroke="var(--line)" vertical={false} /><XAxis dataKey="k" {...axis} interval="preserveStartEnd" /><YAxis {...axis} width={32} allowDecimals={false} /><Tooltip {...tip} cursor={{ fill: "var(--hover)" }} /><Bar dataKey="v" name="Check-ins" fill="#f99c00" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>
  );
}
