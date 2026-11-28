export interface ActionState {
  status: "idle" | "success" | "error";
  message?: string;
  /** Relative navigation target after a successful mutation. */
  redirectTo?: string;
  /** Development-only password reset link (never populated in production). */
  resetUrl?: string;
}

export const initialActionState: ActionState = { status: "idle" };
