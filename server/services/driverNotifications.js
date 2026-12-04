import DriverNotification from "../models/DriverNotification.js";

export const createDriverAssignmentNotification = async ({
  assignmentId,
  booking,
  driverId,
  session,
  notificationModel = DriverNotification,
}) => {
  await notificationModel.updateOne(
    { assignmentId },
    {
      $setOnInsert: {
        assignmentId,
        driver: driverId,
        booking: booking._id,
        bookingNumber: booking.bookingNumber || null,
        pickupLocation: booking.pickupLocation,
        dropoffLocation: booking.dropoffLocation,
        pickupDate: booking.pickupDate,
      },
    },
    { upsert: true, session },
  );
};

export const persistDriverAssignment = async ({
  booking,
  driver,
  assignmentId,
  isNewAssignment,
  session,
  notificationModel = DriverNotification,
}) => {
  booking.driver = driver._id;
  booking.driverStatus = "assigned";
  booking.driverAssignmentId = assignmentId;
  await booking.save({ session });

  if (isNewAssignment) {
    await createDriverAssignmentNotification({
      assignmentId,
      booking,
      driverId: driver._id,
      session,
      notificationModel,
    });
  }
};
