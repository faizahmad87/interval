"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Catalog } from "@/content/catalog";

const Ctx = createContext<Catalog | null>(null);

export function CatalogProvider({ catalog, children }: { catalog: Catalog; children: ReactNode }) {
  return <Ctx.Provider value={catalog}>{children}</Ctx.Provider>;
}

export function useCatalog(): Catalog {
  const v = useContext(Ctx);
  if (!v) throw new Error("useCatalog must be used inside <CatalogProvider>");
  return v;
}
