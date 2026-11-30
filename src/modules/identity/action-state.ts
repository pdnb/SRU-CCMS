export interface ActionState {
  status: "idle" | "success" | "error";
  message?: string;
  /** Relative navigation target after a successful mutation. */
  redirectTo?: string;
  /** Development-only password reset link (never populated in production). */
  resetUrl?: string;
  /** A newly issued credential, shown once to its creator. */
  secret?: string;
}

export const initialActionState: ActionState = { status: "idle" };
