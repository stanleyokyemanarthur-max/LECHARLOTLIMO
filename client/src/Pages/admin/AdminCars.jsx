import React, { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { useSelector } from "react-redux";
import { Plus, Search } from "lucide-react";

import { API_ORIGIN } from "../../config/api";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminField,
  AdminInput,
  AdminModal,
  AdminPageHeader,
  AdminSelect,
  AdminTable,
} from "./ui";

const EMPTY_FORM = {
  name: "",
  type: "SUV",
  seats: "",
  transmission: "Automatic",
  fuel: "",
  speed: "",
  perMileRate: "",
  rateMultiplier: 1,
  totalUnits: 1,
  fleetKey: "",
  image: null,
  status: "available",
};

const errorMessage = (error, fallback) =>
  error.response?.data?.message || error.response?.data?.error || fallback;

const money = (value) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(Number(value) || 0);

export default function AdminCars() {
  const token = useSelector((state) => state.auth.token);
  const [cars, setCars] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [detailsCar, setDetailsCar] = useState(null);
  const [editingCar, setEditingCar] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const authHeaders = useMemo(
    () => ({ Authorization: `Bearer ${token}` }),
    [token],
  );

  const fetchCars = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const { data } = await axios.get(`${API_ORIGIN}/api/fleet`);
      setCars(Array.isArray(data) ? data : []);
    } catch (error) {
      setLoadError(errorMessage(error, "Fleet vehicles could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCars();
  }, [fetchCars]);

  const filteredCars = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return cars;
    return cars.filter((car) =>
      [car.name, car.type, car.fleetKey, car.status]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query)),
    );
  }, [cars, search]);

  const openCreateForm = () => {
    setEditingCar(null);
    setForm({ ...EMPTY_FORM });
    setActionError("");
    setFormOpen(true);
  };

  const openEditForm = (car) => {
    setEditingCar(car);
    setForm({
      name: car.name || "",
      type: car.type || "SUV",
      seats: car.seats ?? "",
      transmission: car.transmission || "Automatic",
      fuel: car.fuel || "",
      speed: car.speed || "",
      perMileRate: car.perMileRate ?? "",
      rateMultiplier: car.rateMultiplier ?? 1,
      totalUnits: car.totalUnits ?? 1,
      fleetKey: car.fleetKey || "",
      image: null,
      status: car.status || "available",
    });
    setActionError("");
    setFormOpen(true);
  };

  const closeForm = () => {
    if (actionLoading) return;
    setFormOpen(false);
    setEditingCar(null);
    setForm({ ...EMPTY_FORM });
    setActionError("");
  };

  const handleChange = (event) => {
    const { name, value, files } = event.target;
    setForm((current) => ({
      ...current,
      [name]: files ? files[0] || null : value,
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setActionLoading(true);
    setActionError("");

    try {
      const payload = new FormData();
      Object.entries(form).forEach(([key, value]) => {
        if (value === null || value === undefined || value === "") return;
        if (["perMileRate", "rateMultiplier", "totalUnits", "seats"].includes(key)) {
          payload.append(key, Number(value));
        } else {
          payload.append(key, value);
        }
      });

      const response = editingCar
        ? await axios.put(
            `${API_ORIGIN}/api/fleet/${editingCar._id}`,
            payload,
            { headers: authHeaders },
          )
        : await axios.post(`${API_ORIGIN}/api/fleet`, payload, {
            headers: authHeaders,
          });

      setCars((current) =>
        editingCar
          ? current.map((car) =>
              car._id === editingCar._id ? response.data : car,
            )
          : [...current, response.data],
      );
      setFormOpen(false);
      setEditingCar(null);
      setForm({ ...EMPTY_FORM });
    } catch (error) {
      setActionError(errorMessage(error, "Fleet vehicle could not be saved."));
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = async (car) => {
    if (!window.confirm(`Delete ${car.name || "this vehicle"} from the fleet?`)) {
      return;
    }
    setDeletingId(car._id);
    setActionError("");
    try {
      await axios.delete(`${API_ORIGIN}/api/fleet/${car._id}`, {
        headers: authHeaders,
      });
      setCars((current) => current.filter((item) => item._id !== car._id));
      if (detailsCar?._id === car._id) setDetailsCar(null);
    } catch (error) {
      setActionError(errorMessage(error, "Fleet vehicle could not be deleted."));
    } finally {
      setDeletingId("");
    }
  };

  const columns = [
      {
        key: "vehicle",
        label: "Vehicle",
        render: (car) => (
          <div className="flex min-w-40 items-center gap-3">
            {car.image ? (
              <img
                src={car.image}
                alt=""
                className="h-12 w-16 shrink-0 rounded-lg object-cover"
                loading="lazy"
              />
            ) : (
              <div
                className="h-12 w-16 shrink-0 rounded-lg bg-[var(--admin-surface-muted)]"
                aria-hidden="true"
              />
            )}
            <div className="min-w-0">
              <p className="truncate font-medium text-[var(--admin-text)]">
                {car.name || "Unnamed vehicle"}
              </p>
              <p className="text-xs text-[var(--admin-text-subtle)]">{car.type || "—"}</p>
            </div>
          </div>
        ),
      },
      { key: "seats", label: "Seats" },
      { key: "fleetKey", label: "Fleet key", hideOnMobile: true },
      { key: "totalUnits", label: "Units", hideOnMobile: true },
      {
        key: "rateMultiplier",
        label: "Multiplier",
        hideOnMobile: true,
        render: (car) => `${Number(car.rateMultiplier) || 1}×`,
      },
      {
        key: "perMileRate",
        label: "Rate / mile",
        render: (car) => (
          <span className="whitespace-nowrap">{money(car.perMileRate)}</span>
        ),
      },
      {
        key: "status",
        label: "Availability",
        render: (car) => (
          <AdminBadge
            variant={car.status === "unavailable" ? "warning" : "success"}
            dot
          >
            {car.status || "available"}
          </AdminBadge>
        ),
      },
      {
        key: "actions",
        label: "Actions",
        render: (car) => (
          <div className="flex flex-wrap gap-2">
            <AdminButton
              variant="secondary"
              size="sm"
              onClick={() => setDetailsCar(car)}
            >
              View
            </AdminButton>
            <AdminButton
              variant="secondary"
              size="sm"
              onClick={() => openEditForm(car)}
            >
              Edit
            </AdminButton>
            <AdminButton
              variant="danger"
              size="sm"
              disabled={Boolean(deletingId)}
              loading={deletingId === car._id}
              onClick={() => handleDelete(car)}
            >
              Delete
            </AdminButton>
          </div>
        ),
      },
    ];

  const formFields = [
    { name: "name", label: "Vehicle name", required: true },
    { name: "fleetKey", label: "Fleet key", required: true },
    { name: "seats", label: "Passenger seats", type: "number", required: true },
    { name: "transmission", label: "Transmission", required: true },
    { name: "fuel", label: "Fuel type", required: true },
    { name: "speed", label: "Speed" },
    { name: "totalUnits", label: "Fleet units", type: "number", min: 1 },
    {
      name: "rateMultiplier",
      label: "Rate multiplier",
      type: "number",
      min: 0,
      step: "any",
    },
    {
      name: "perMileRate",
      label: "Rate per mile (USD)",
      type: "number",
      min: 0,
      step: "any",
      required: true,
    },
  ];

  return (
    <div className="mx-auto w-full max-w-[1500px]">
      <AdminPageHeader
        eyebrow="Business"
        title="Fleet management"
        description="Maintain vehicle details, availability, and the fleet records used by the customer booking experience."
        actions={
          <AdminButton
            leftIcon={<Plus size={16} aria-hidden="true" />}
            onClick={openCreateForm}
          >
            Add vehicle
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

      <AdminCard className="mb-5">
        <AdminField label="Search fleet">
          <AdminInput
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Vehicle, type, fleet key, availability…"
            leadingIcon={<Search size={16} />}
          />
        </AdminField>
      </AdminCard>

      <AdminCard
        title="Vehicles"
        description={`${filteredCars.length} vehicle${filteredCars.length === 1 ? "" : "s"} in the current view.`}
        action={
          <AdminButton variant="secondary" size="sm" onClick={fetchCars} loading={loading}>
            Refresh
          </AdminButton>
        }
        flush
      >
        <AdminTable
          caption="Fleet vehicle inventory"
          columns={columns}
          data={filteredCars}
          rowKey="_id"
          loading={loading}
          error={loadError || null}
          onRetry={fetchCars}
          emptyTitle="No fleet vehicles found"
          emptyDescription="Add a vehicle or adjust the search to see other fleet records."
        />
      </AdminCard>

      <AdminModal
        open={formOpen}
        onClose={closeForm}
        title={editingCar ? "Edit fleet vehicle" : "Add fleet vehicle"}
        description="Vehicle fields are saved to the existing fleet service."
        size="lg"
        closeOnOverlayClick={!actionLoading}
        footer={
          <>
            <AdminButton
              variant="secondary"
              onClick={closeForm}
              disabled={actionLoading}
            >
              Cancel
            </AdminButton>
            <AdminButton
              type="submit"
              form="fleet-vehicle-form"
              loading={actionLoading}
            >
              Save vehicle
            </AdminButton>
          </>
        }
      >
        <form id="fleet-vehicle-form" onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {formFields.map((field) => (
              <AdminField key={field.name} label={field.label} required={field.required}>
                <AdminInput
                  name={field.name}
                  type={field.type || "text"}
                  min={field.min}
                  step={field.step}
                  required={field.required}
                  value={form[field.name]}
                  onChange={handleChange}
                />
              </AdminField>
            ))}
            <AdminField label="Vehicle class" required>
              <AdminSelect name="type" value={form.type} onChange={handleChange}>
                {["SUV", "Luxury", "Sedan", "Economy"].map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </AdminSelect>
            </AdminField>
            <AdminField label="Availability">
              <AdminSelect name="status" value={form.status} onChange={handleChange}>
                <option value="available">Available</option>
                <option value="unavailable">Unavailable</option>
              </AdminSelect>
            </AdminField>
            <AdminField
              label="Vehicle image"
              required={!editingCar}
              hint={editingCar ? "Choose a file only if you want to replace the current image." : undefined}
              className="sm:col-span-2"
            >
              <AdminInput
                name="image"
                type="file"
                accept="image/*"
                required={!editingCar}
                onChange={handleChange}
              />
            </AdminField>
          </div>
          {actionError && (
            <p role="alert" className="text-sm text-[var(--admin-danger)]">
              {actionError}
            </p>
          )}
      </form>
      </AdminModal>

      <AdminModal
        open={Boolean(detailsCar)}
        onClose={() => setDetailsCar(null)}
        title={detailsCar?.name || "Vehicle details"}
        description="Fleet record details"
      >
        {detailsCar && (
          <div className="space-y-5">
            {detailsCar.image && (
              <img
                src={detailsCar.image}
                alt={`${detailsCar.name || "Fleet vehicle"}`}
                className="h-48 w-full rounded-xl object-cover"
              />
            )}
            <dl className="grid grid-cols-2 gap-4 text-sm">
              {[
                ["Class", detailsCar.type],
                ["Passenger seats", detailsCar.seats],
                ["Transmission", detailsCar.transmission],
                ["Fuel", detailsCar.fuel],
                ["Speed", detailsCar.speed],
                ["Fleet key", detailsCar.fleetKey],
                ["Total units", detailsCar.totalUnits],
                ["Rate multiplier", `${Number(detailsCar.rateMultiplier) || 1}×`],
                ["Rate per mile", money(detailsCar.perMileRate)],
                ["Availability", detailsCar.status || "available"],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-[var(--admin-text-muted)]">{label}</dt>
                  <dd className="mt-1 break-words font-medium text-[var(--admin-text)]">
                    {value || "—"}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </AdminModal>
    </div>
  );
}
