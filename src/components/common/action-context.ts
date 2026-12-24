"use client";

import { createContext } from "react";

/** Set by the drawer or dialog around a form; called once the action succeeds. */
export const ActionDoneContext = createContext<(() => void) | null>(null);
