import { configureStore } from "@reduxjs/toolkit";
import authReducer from "../slices/authSlice.js";
import bookingReducer from "../slices/bookingSlice.js";
import { alertsReducer } from "./reducers/alertsReducer.js";
import rewardsReducer from "../slices/rewardsSlice.js"
import adminrewardsReducer from "../slices/adminRewardsSlice.js"
import { createGuestAuthState } from "../slices/authSlice.js";

const reducer = {
  auth: authReducer,
  bookings: bookingReducer,
  alerts: alertsReducer,
  rewards: rewardsReducer,
  adminRewards: adminrewardsReducer,
};

export const createAppStore = (preloadedState) =>
  configureStore({
    reducer,
    ...(preloadedState ? { preloadedState } : {}),
  });

export const createPublicStore = () =>
  createAppStore({ auth: createGuestAuthState() });

const store = createAppStore();

export default store;
