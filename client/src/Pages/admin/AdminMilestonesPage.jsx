import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { useSelector } from "react-redux";
import { Plus } from "lucide-react";

import MilestoneForm from "../../Components/MilestoneForm";
import { API_ORIGIN } from "../../config/api";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminPageHeader,
  AdminTable,
} from "./ui";

export default function AdminMilestonesPage() {
  const token = useSelector((state) => state.auth.token);
  const [milestones, setMilestones] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionId, setActionId] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [selectedMilestone, setSelectedMilestone] = useState(null);

  const fetchMilestones = useCallback(async () => {
    if (!token) {
      setLoading(false);
      setError("Admin session unavailable. Sign in again to continue.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const { data } = await axios.get(`${API_ORIGIN}/api/admin/milestones`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setMilestones(Array.isArray(data) ? data : []);
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          requestError.response?.data?.error ||
          "Milestones could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchMilestones();
  }, [fetchMilestones]);

  const toggleMilestone = async (milestone) => {
    setActionId(milestone._id);
    setActionError("");
    try {
      const { data } = await axios.patch(
        `${API_ORIGIN}/api/admin/milestones/${milestone._id}/toggle`,
        {},
        { headers: { Authorization: `Bearer ${token}` } },
      );
      setMilestones((current) =>
        current.map((item) => (item._id === milestone._id ? data : item)),
      );
    } catch (requestError) {
      setActionError(
        requestError.response?.data?.message ||
          requestError.response?.data?.error ||
          "Milestone status could not be changed.",
      );
    } finally {
      setActionId("");
    }
  };

  const openCreateForm = () => {
    setSelectedMilestone(null);
    setFormOpen(true);
  };

  const openEditForm = (milestone) => {
    setSelectedMilestone(milestone);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setSelectedMilestone(null);
  };

  const columns = [
      {
        key: "name",
        label: "Milestone",
        render: (milestone) => (
          <span className="font-medium text-[var(--admin-text)]">
            {milestone.name}
          </span>
        ),
      },
      {
        key: "trigger",
        label: "Trigger",
        render: (milestone) => (
          <div>
            <p className="text-[var(--admin-text)]">{milestone.triggerType}</p>
            <p className="mt-1 text-xs text-[var(--admin-text-subtle)]">
              Threshold: {milestone.threshold ?? "—"}
            </p>
          </div>
        ),
      },
      {
        key: "reward",
        label: "Reward",
        render: (milestone) => (
          <div>
            <p className="text-[var(--admin-text)]">
              {milestone.rewardTemplate?.title || "—"}
            </p>
            <p className="mt-1 text-xs text-[var(--admin-text-subtle)]">
              {milestone.rewardTemplate?.type || "—"}
              {milestone.rewardTemplate?.value !== undefined
                ? ` · ${milestone.rewardTemplate.value}`
                : ""}
            </p>
          </div>
        ),
      },
      {
        key: "isActive",
        label: "Status",
        render: (milestone) => (
          <AdminBadge
            variant={milestone.isActive ? "success" : "neutral"}
            dot
          >
            {milestone.isActive ? "Active" : "Disabled"}
          </AdminBadge>
        ),
      },
      {
        key: "actions",
        label: "Actions",
        render: (milestone) => (
          <div className="flex flex-wrap gap-2">
            <AdminButton
              variant="secondary"
              size="sm"
              onClick={() => openEditForm(milestone)}
            >
              Edit
            </AdminButton>
            <AdminButton
              variant="secondary"
              size="sm"
              disabled={Boolean(actionId)}
              loading={actionId === milestone._id}
              onClick={() => toggleMilestone(milestone)}
            >
              {milestone.isActive ? "Disable" : "Activate"}
            </AdminButton>
          </div>
        ),
      },
    ];

  return (
    <div className="mx-auto w-full max-w-[1500px]">
      <AdminPageHeader
        eyebrow="Loyalty"
        title="Milestone campaigns"
        description="Configure the existing ride-count and spend-threshold reward triggers."
        actions={
          <AdminButton
            leftIcon={<Plus size={16} aria-hidden="true" />}
            onClick={openCreateForm}
          >
            New milestone
          </AdminButton>
        }
      />

      {actionError && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-[var(--admin-danger)] bg-[var(--admin-danger-soft)] p-3 text-sm text-[var(--admin-danger)]"
        >
          {actionError}
        </p>
      )}

      <AdminCard
        title="Milestone campaigns"
        description={`${milestones.length.toLocaleString()} configured milestone${milestones.length === 1 ? "" : "s"}.`}
        action={
          <AdminButton variant="secondary" size="sm" onClick={fetchMilestones} loading={loading}>
            Refresh
          </AdminButton>
        }
        flush
      >
        <AdminTable
          caption="Loyalty milestone campaigns"
          columns={columns}
          data={milestones}
          rowKey="_id"
          loading={loading}
          error={error || null}
          onRetry={fetchMilestones}
          emptyTitle="No milestone campaigns"
          emptyDescription="Create a campaign to configure an existing loyalty trigger."
        />
      </AdminCard>

      {formOpen && (
        <MilestoneForm
          key={selectedMilestone?._id || "create"}
          milestone={selectedMilestone}
          onClose={closeForm}
          onSaved={fetchMilestones}
        />
      )}
    </div>
  );
}
