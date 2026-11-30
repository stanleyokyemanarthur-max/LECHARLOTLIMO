import { PayPalButtons, FUNDING } from "@paypal/react-paypal-js";
import { API_ORIGIN } from "../config/api";
import axios from "axios";
import { useNavigate } from "react-router-dom";

export default function PayPalButton({
  bookingId,
  token,
  onAuthExpired,
  onError,
}) {
  const navigate = useNavigate();
  const headers = token
    ? { Authorization: `Bearer ${token}` }
    : {};

  const captureOrder = (orderID) => axios.post(
    `${API_ORIGIN}/api/paypal/capture-order`,
    { orderID, bookingId },
    { headers },
  );

  const goToBookingSuccess = (orderID) => {
    navigate(
      `/booking-success?source=paypal&bookingId=${encodeURIComponent(bookingId)}&token=${encodeURIComponent(orderID)}`,
      { replace: true },
    );
  };

  return (
    <PayPalButtons
      fundingSource={FUNDING.PAYPAL}
      style={{
        layout: "vertical",
        label: "paypal",
        color: "gold",
        shape: "rect",
        height: 50,
      }}
      createOrder={async () => {
        try {
          const res = await axios.post(
            `${API_ORIGIN}/api/paypal/create-order`,
            { bookingId },
            { headers },
          );

          if (res.data.captureRequired) {
            const captureRes = await captureOrder(res.data.id);
            if (!captureRes.data.success) {
              throw new Error("PayPal payment has not completed yet.");
            }
            goToBookingSuccess(res.data.id);
          }

          return res.data.id;
        } catch (error) {
          if (error.response?.status === 401) onAuthExpired?.();
          onError?.(error.response?.data?.error || "Unable to start PayPal checkout.");
          throw error;
        }
      }}
      onApprove={async (data) => {
        try {
          const res = await captureOrder(data.orderID);

          if (res.data.success) {
            goToBookingSuccess(data.orderID);
          } else {
            onError?.("PayPal payment has not completed yet.");
          }
        } catch (err) {
          if (err.response?.status === 401) onAuthExpired?.();
          onError?.(
            err.response?.data?.error ||
            err.response?.data?.message ||
            "Unable to complete PayPal payment.",
          );
        }
      }}
      onError={() => onError?.("PayPal could not be opened. Please try again.")}
    />
  );
}
