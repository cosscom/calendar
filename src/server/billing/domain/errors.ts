export interface BillingNotConfigured {
  readonly type: "BillingNotConfigured";
  readonly message: string;
}

export interface CheckoutFailed {
  readonly type: "CheckoutFailed";
  readonly detail: string;
  readonly message: string;
}

export type BillingError = BillingNotConfigured | CheckoutFailed;

export const billingNotConfigured = (): BillingNotConfigured => ({
  type: "BillingNotConfigured",
  message: "Billing isn't configured on this deployment.",
});

export const checkoutFailed = (detail: string): CheckoutFailed => ({
  type: "CheckoutFailed",
  detail,
  message: `Checkout could not be started: ${detail}`,
});
