"use client";
import { ResourcePage } from "./ResourcePage";
import { RESOURCES } from "@/lib/admin/resources";

export function ResourceView({ resource }: { resource: string }) {
  const cfg = RESOURCES[resource];
  return cfg ? <ResourcePage cfg={cfg} /> : null;
}
