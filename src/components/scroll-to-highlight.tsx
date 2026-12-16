"use client";

import { useEffect } from "react";

/** The highlight streams in after the page shell, so a #hash alone can't scroll to it. */
export function ScrollToHighlight() {
  useEffect(() => {
    document.getElementById("hl")?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, []);
  return null;
}
