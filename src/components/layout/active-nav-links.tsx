"use client";

import { usePathname } from "next/navigation";
import { NavLinks } from "./nav-links";

export function ActiveNavLinks() {
  return <NavLinks pathname={usePathname()} />;
}
