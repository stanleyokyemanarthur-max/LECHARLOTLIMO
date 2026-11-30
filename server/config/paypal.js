import paypal from "@paypal/checkout-server-sdk";

const paypalEnvironment = process.env.PAYPAL_ENV?.trim().toLowerCase();
const clientId = process.env.PAYPAL_CLIENT_ID;
const clientSecret = process.env.PAYPAL_CLIENT_SECRET;

if (!["sandbox", "live", "production"].includes(paypalEnvironment)) {
  throw new Error("PAYPAL_ENV must be explicitly set to sandbox, live, or production");
}
if (!clientId || !clientSecret) {
  throw new Error("PayPal credentials are required");
}

const useLiveEnvironment = ["live", "production"].includes(paypalEnvironment);
const environment = useLiveEnvironment
  ? new paypal.core.LiveEnvironment(clientId, clientSecret)
  : new paypal.core.SandboxEnvironment(clientId, clientSecret);

const client = new paypal.core.PayPalHttpClient(environment);

export default client;
