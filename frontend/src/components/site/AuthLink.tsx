"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { hasSession } from "@/lib/auth";

/** Shows Login or My account depending on a stored session (resolved after mount to keep SSR HTML static). */
export function AuthLink({ className }: { className?: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const u = () => setOn(hasSession());
    u();
    window.addEventListener("fmf-auth", u);
    return () => window.removeEventListener("fmf-auth", u);
  }, []);
  return <Link href={on ? "/account" : "/login"} className={className}>{on ? "My account" : "Login"}</Link>;
}
