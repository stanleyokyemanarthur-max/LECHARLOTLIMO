import { useEffect, useState } from "react";
import axios from "axios";
import { useSelector } from "react-redux";

import { API_ORIGIN } from "../config/api";
import {
  AdminButton,
  AdminField,
  AdminInput,
  AdminModal,
  AdminSelect,
} from "../Pages/admin/ui";

const emptyValues = {
  name: "",
  triggerType: "RIDES",
  threshold: 1,
  rewardTitle: "",
  rewardType: "freeRide",
  rewardDescription: "",
  rewardValue: 1,
  isActive: true,
};

const valuesFromMilestone = (milestone) =>
  milestone
    ? {
        name: milestone.name || "",
        triggerType: milestone.triggerType || "RIDES",
        threshold: milestone.threshold ?? 1,
        rewardTitle: milestone.rewardTemplate?.title || "",
        rewardType: milestone.rewardTemplate?.type || "freeRide",
        rewardDescription: milestone.rewardTemplate?.description || "",
        rewardValue: milestone.rewardTemplate?.value ?? 1,
        isActive: milestone.isActive !== false,
      }
    : { ...emptyValues };

export default function MilestoneForm({ milestone, onClose, onSaved }) {
  const token = useSelector((state) => state.auth.token);
  const [values, setValues] = useState(() => valuesFromMilestone(milestone));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const isEditing = Boolean(milestone?._id);

  useEffect(() => {
    setValues(valuesFromMilestone(milestone));
    setError("");
  }, [milestone]);

  const update = (event) => {
    const { name, value, type, checked } = event.target;
    setValues((current) => ({
      ...current,
      [name]:
        type === "checkbox"
          ? checked
          : type === "number"
            ? Number(value)
            : value,
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!token) {
      setError("Admin session unavailable. Sign in again before saving.");
      return;
    }
    setLoading(true);
    setError("");

    const body = {
      name: values.name.trim(),
      triggerType: values.triggerType,
      threshold: values.threshold,
      rewardTemplate: {
        title: values.rewardTitle.trim(),
        type: values.rewardType,
        description: values.rewardDescription.trim(),
        value: values.rewardValue,
      },
      ...(isEditing ? { isActive: values.isActive } : {}),
    };

    try {
      const request = isEditing
        ? axios.put(`${API_ORIGIN}/api/admin/milestones/${milestone._id}`, body, {
            headers: { Authorization: `Bearer ${token}` },
          })
        : axios.post(`${API_ORIGIN}/api/admin/milestones`, body, {
            headers: { Authorization: `Bearer ${token}` },
          });
      await request;
      await onSaved?.();
      onClose();
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          requestError.response?.data?.error ||
          requestError.message ||
          "Milestone could not be saved.",
      );
    } finally {
      setLoading(false);
    }
  };

  const close = () => {
    if (!loading) onClose();
  };

  return (
    <AdminModal
      open
      onClose={close}
      title={isEditing ? "Edit milestone" : "Create milestone"}
      description="Define the existing customer milestone trigger and reward template."
      size="lg"
      closeOnOverlayClick={!loading}
      footer={
        <>
          <AdminButton variant="secondary" onClick={close} disabled={loading}>
            Cancel
          </AdminButton>
          <AdminButton
            type="submit"
            form="milestone-form"
            loading={loading}
            disabled={!token}
          >
            {isEditing ? "Save changes" : "Create milestone"}
          </AdminButton>
        </>
      }
    >
      <form id="milestone-form" onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-[var(--admin-danger)] bg-[var(--admin-danger-soft)] p-3 text-sm text-[var(--admin-danger)]"
          >
            {error}
          </p>
        )}

        <AdminField label="Milestone name" required>
          <AdminInput
            name="name"
            value={values.name}
            onChange={update}
            placeholder="For example, First 5 Rides"
            maxLength={120}
            required
          />
        </AdminField>

        <div className="grid gap-4 sm:grid-cols-2">
          <AdminField
            label="Trigger"
            required
            hint={
              values.triggerType === "BIRTHDAY"
                ? "This legacy trigger is not accrued. Keep it unchanged or switch to Rides or Spend."
                : "Birthday-based accrual is not supported."
            }
          >
            <AdminSelect
              name="triggerType"
              value={values.triggerType}
              onChange={update}
              required
            >
              {values.triggerType === "BIRTHDAY" && (
                <option value="BIRTHDAY" disabled>
                  Birthday (legacy; unsupported)
                </option>
              )}
              <option value="RIDES">Rides</option>
              <option value="SPEND">Spend</option>
            </AdminSelect>
          </AdminField>
          <AdminField
            label={values.triggerType === "SPEND" ? "Spend threshold" : "Threshold"}
            hint={values.triggerType === "SPEND" ? "Use the same currency convention as the existing milestone rules." : undefined}
            required
          >
            <AdminInput
              name="threshold"
              type="number"
              min="0"
              step="any"
              value={values.threshold}
              onChange={update}
              required
            />
          </AdminField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <AdminField label="Reward title" required>
            <AdminInput
              name="rewardTitle"
              value={values.rewardTitle}
              onChange={update}
              maxLength={120}
              required
            />
          </AdminField>
          <AdminField label="Reward type" required>
            <AdminSelect
              name="rewardType"
              value={values.rewardType}
              onChange={update}
              required
            >
              <option value="freeRide">Free ride</option>
              <option value="discount">Discount</option>
            </AdminSelect>
          </AdminField>
        </div>

        <AdminField label="Reward description">
          <AdminInput
            name="rewardDescription"
            value={values.rewardDescription}
            onChange={update}
            placeholder="Optional description shown with the reward"
            maxLength={240}
          />
        </AdminField>

        <AdminField
          label="Reward value"
          hint={values.rewardType === "discount" ? "Enter the value expected by the existing discount workflow." : "Enter the value used by the existing reward workflow."}
          required
        >
          <AdminInput
            name="rewardValue"
            type="number"
            min="0"
            step="any"
            value={values.rewardValue}
            onChange={update}
            required
          />
        </AdminField>

        {isEditing && (
          <label className="flex min-h-11 items-center gap-3 text-sm text-[var(--admin-text)]">
            <input
              name="isActive"
              type="checkbox"
              checked={values.isActive}
              onChange={update}
              className="h-4 w-4 accent-[var(--admin-gold)]"
            />
            Milestone is active
          </label>
        )}
      </form>
    </AdminModal>
  );
}
