import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAdminAuth } from "./adminAuthContext";
import {
  listScheduleShows,
  listSchedules,
  saveShowSchedules,
} from "./showManagementRepository";
import "./schedule-management.css";

const pageSize = 12;
const weekdays = [
  { value: 1, label: "Monday", shortLabel: "Mon" },
  { value: 2, label: "Tuesday", shortLabel: "Tue" },
  { value: 3, label: "Wednesday", shortLabel: "Wed" },
  { value: 4, label: "Thursday", shortLabel: "Thu" },
  { value: 5, label: "Friday", shortLabel: "Fri" },
  { value: 6, label: "Saturday", shortLabel: "Sat" },
  { value: 7, label: "Sunday", shortLabel: "Sun" },
];

export default function ScheduleManagementPage() {
  const { permissions, profile } = useAdminAuth();
  const isMaster = profile?.role === "master_admin";
  const hasPermission = (action) =>
    isMaster ||
    permissions.some(
      (permission) =>
        permission.section === "shows" &&
        (permission.action === action || permission.action === "manage"),
    );
  const canCreate = hasPermission("create");
  const canEdit = hasPermission("edit");

  const [schedules, setSchedules] = useState([]);
  const [shows, setShows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState("");
  const [dayFilter, setDayFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showStatusFilter, setShowStatusFilter] = useState("all");
  const [view, setView] = useState("list");
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;

    async function loadScheduleData() {
      setLoading(true);
      setError("");
      try {
        const [scheduleRows, showRows] = await Promise.all([
          listSchedules(),
          listScheduleShows(),
        ]);
        if (active) {
          setSchedules(scheduleRows);
          setShows(showRows);
        }
      } catch (loadError) {
        if (active) {
          setError(getErrorMessage(loadError, "Could not load schedules."));
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadScheduleData();
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const filteredSchedules = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase();
    return schedules.filter((schedule) => {
      const matchesSearch =
        !normalizedSearch ||
        [schedule.show?.title, schedule.show?.presenterName, schedule.show?.slug]
          .filter(Boolean)
          .some((value) => value.toLocaleLowerCase().includes(normalizedSearch));
      const matchesDay =
        dayFilter === "all" || schedule.days.includes(Number(dayFilter));
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" ? schedule.isActive : !schedule.isActive);
      const matchesShowStatus =
        showStatusFilter === "all" ||
        schedule.show?.status === showStatusFilter;
      return matchesSearch && matchesDay && matchesStatus && matchesShowStatus;
    });
  }, [dayFilter, schedules, search, showStatusFilter, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(filteredSchedules.length / pageSize));
  const pageSchedules = filteredSchedules.slice(
    (page - 1) * pageSize,
    page * pageSize,
  );

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  function refresh() {
    setReloadKey((key) => key + 1);
  }

  function openEditor(schedule = null) {
    setNotice("");
    setEditor({ schedule });
  }

  async function handleSave(values) {
    const originalShowId = editor.schedule?.showId ?? values.showId;
    const slotOrder = editor.schedule
      ? editor.schedule.slotOrder
      : getNextSlotOrder(schedules, values.showId);
    if (slotOrder > 32767) {
      throw new Error("The selected show has reached its schedule slot limit.");
    }

    await saveShowSchedules(originalShowId, [
      {
        ...values,
        id: editor.schedule?.id,
        slotOrder,
      },
    ]);

    setEditor(null);
    setNotice(
      editor.schedule ? "Schedule changes saved." : "Schedule created.",
    );
    setPage(1);
    refresh();
  }

  return (
    <section className="admin-page schedule-management">
      <div className="admin-page__heading">
        <div>
          <span className="admin-eyebrow">CONTENT / MANAGEMENT</span>
          <h1>Show Schedules</h1>
          <p>Manage recurring broadcast slots for existing shows.</p>
        </div>
        {canCreate && (
          <button
            className="admin-button"
            onClick={() => openEditor()}
            type="button"
          >
            Add schedule
          </button>
        )}
      </div>

      {notice && (
        <div className="admin-alert schedule-management__success" role="status">
          {notice}
        </div>
      )}
      <div className="schedule-management__toolbar">
        <label className="admin-field schedule-management__search">
          <span>Search show or presenter</span>
          <input
            onChange={(event) => {
              setPage(1);
              setSearch(event.target.value);
            }}
            placeholder="Show title, presenter or slug"
            type="search"
            value={search}
          />
        </label>
        <label className="admin-field">
          <span>Broadcast day</span>
          <select
            onChange={(event) => {
              setPage(1);
              setDayFilter(event.target.value);
            }}
            value={dayFilter}
          >
            <option value="all">All days</option>
            {weekdays.map((day) => (
              <option key={day.value} value={day.value}>
                {day.label}
              </option>
            ))}
          </select>
        </label>
        <label className="admin-field">
          <span>Schedule status</span>
          <select
            onChange={(event) => {
              setPage(1);
              setStatusFilter(event.target.value);
            }}
            value={statusFilter}
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
        <label className="admin-field">
          <span>Show status</span>
          <select
            onChange={(event) => {
              setPage(1);
              setShowStatusFilter(event.target.value);
            }}
            value={showStatusFilter}
          >
            <option value="all">All show statuses</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </select>
        </label>
        <div className="schedule-management__view-toggle" aria-label="Schedule view">
          <button
            aria-pressed={view === "list"}
            className={view === "list" ? "is-active" : ""}
            onClick={() => setView("list")}
            type="button"
          >
            List
          </button>
          <button
            aria-pressed={view === "week"}
            className={view === "week" ? "is-active" : ""}
            onClick={() => setView("week")}
            type="button"
          >
            Week
          </button>
        </div>
        <button
          className="show-management__refresh"
          disabled={loading}
          onClick={refresh}
          type="button"
        >
          Refresh
        </button>
      </div>

      {error ? (
        <div className="admin-alert" role="alert">
          <span>{error}</span>
          <button className="admin-text-button" onClick={refresh} type="button">
            Retry
          </button>
        </div>
      ) : loading ? (
        <div className="admin-card schedule-management__state" aria-live="polite">
          Loading schedules…
        </div>
      ) : schedules.length === 0 ? (
        <div className="admin-card schedule-management__state" role="status">
          <span className="admin-eyebrow">SCHEDULE DIRECTORY</span>
          <h2>No schedules found.</h2>
          <p>
            {canCreate
              ? "Add a schedule to an existing show. No sample schedule records are shown."
              : "Schedules will appear here when available to your account."}
          </p>
        </div>
      ) : filteredSchedules.length === 0 ? (
        <div className="admin-card schedule-management__state" role="status">
          <span className="admin-eyebrow">SCHEDULE DIRECTORY</span>
          <h2>No schedules match these filters.</h2>
          <p>Try changing the search, day or status filters.</p>
        </div>
      ) : (
        <>
          <div className="schedule-management__count" aria-live="polite">
            {filteredSchedules.length}{" "}
            {filteredSchedules.length === 1 ? "schedule" : "schedules"}
          </div>
          {view === "list" ? (
            <div className="schedule-management__list">
              {pageSchedules.map((schedule) => (
                <ScheduleCard
                  canEdit={canEdit}
                  key={schedule.id}
                  onEdit={() => openEditor(schedule)}
                  schedule={schedule}
                />
              ))}
            </div>
          ) : (
            <WeekView
              canEdit={canEdit}
              onEdit={openEditor}
              schedules={filteredSchedules}
            />
          )}
          {view === "list" && pageCount > 1 && (
            <nav
              aria-label="Schedule directory pages"
              className="show-management__pagination"
            >
              <button
                className="show-management__refresh"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                type="button"
              >
                Previous
              </button>
              <span>
                Page {page} of {pageCount}
              </span>
              <button
                className="show-management__refresh"
                disabled={page >= pageCount}
                onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
                type="button"
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}

      {editor && (
        <ScheduleEditor
          key={editor.schedule?.id ?? "new-schedule"}
          onCancel={() => setEditor(null)}
          onSave={handleSave}
          schedules={schedules}
          schedule={editor.schedule}
          shows={shows}
        />
      )}
    </section>
  );
}

function ScheduleCard({ canEdit, onEdit, schedule }) {
  return (
    <article className="admin-card schedule-card">
      <div className="schedule-card__heading">
        <div>
          <span className={`show-status show-status--${schedule.isActive ? "published" : "archived"}`}>
            {schedule.isActive ? "Active slot" : "Inactive slot"}
          </span>
          {schedule.show?.status && (
            <span className={`show-status show-status--${schedule.show.status}`}>
              {schedule.show.status} show
            </span>
          )}
          <h2>{schedule.show?.title || "Show unavailable"}</h2>
        </div>
        {canEdit && (
          <button className="show-management__secondary-action" onClick={onEdit} type="button">
            Edit
          </button>
        )}
      </div>
      <dl className="schedule-card__details">
        <div>
          <dt>Presenter</dt>
          <dd>{schedule.show?.presenterName || "Not assigned"}</dd>
        </div>
        <div>
          <dt>Broadcast day</dt>
          <dd>{formatDays(schedule.days)}</dd>
        </div>
        <div>
          <dt>Broadcast time</dt>
          <dd>{formatTimeRange(schedule)}</dd>
        </div>
      </dl>
      {schedule.show?.status === "published" && schedule.show.slug && (
        <Link className="schedule-card__link" to={`/shows/${schedule.show.slug}`}>
          VIEW PUBLIC SHOW <span aria-hidden="true">↗</span>
        </Link>
      )}
    </article>
  );
}

function WeekView({ canEdit, onEdit, schedules }) {
  return (
    <div className="schedule-week" aria-label="Weekly schedule">
      {weekdays.map((day) => {
        const daySchedules = schedules
          .filter((schedule) => schedule.days.includes(day.value))
          .sort((left, right) => left.startTime.localeCompare(right.startTime));
        return (
          <section className="schedule-week__day" key={day.value}>
            <h2>{day.label}</h2>
            {daySchedules.length ? (
              <div className="schedule-week__slots">
                {daySchedules.map((schedule) => (
                  <article
                    className={`schedule-week__slot${schedule.isActive ? "" : " schedule-week__slot--inactive"}`}
                    key={schedule.id}
                  >
                    <span>{formatTimeRange(schedule)}</span>
                    <strong>{schedule.show?.title || "Show unavailable"}</strong>
                    <small>{schedule.show?.presenterName || "Presenter not assigned"}</small>
                    {!schedule.isActive && <small>Inactive</small>}
                    {canEdit && (
                      <button onClick={() => onEdit(schedule)} type="button">
                        Edit slot
                      </button>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <p className="schedule-week__empty">No listed slots</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

function ScheduleEditor({ onCancel, onSave, schedules, schedule, shows }) {
  const [values, setValues] = useState(() => ({
    showId: schedule?.showId ?? "",
    days: schedule?.days ?? [],
    startTime: schedule?.startTime ?? "",
    endTime: schedule?.endTime ?? "",
    timezone: schedule?.timezone ?? "Africa/Nairobi",
    isActive: schedule?.isActive ?? true,
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const warnings = useMemo(
    () => findScheduleOverlaps(values, schedules, schedule?.id),
    [schedule?.id, schedules, values],
  );

  function changeValue(key, value) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function toggleDay(day) {
    setValues((current) => ({
      ...current,
      days: current.days.includes(day)
        ? current.days.filter((value) => value !== day)
        : [...current.days, day].sort((left, right) => left - right),
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    const validationError = validateSchedule(values);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (warnings.length && !window.confirm(formatOverlapConfirmation(warnings))) {
      return;
    }
    if (schedule?.isActive && !values.isActive &&
        !window.confirm("Deactivate this schedule? It will no longer appear publicly.")) {
      return;
    }

    setSaving(true);
    try {
      await onSave(values);
    } catch (saveError) {
      setError(getErrorMessage(saveError, "Could not save this schedule."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="schedule-editor__backdrop">
      <section
        aria-labelledby="schedule-editor-title"
        aria-modal="true"
        className="schedule-editor"
        role="dialog"
      >
        <div className="schedule-editor__header">
          <div>
            <span className="admin-eyebrow">SCHEDULE / {schedule ? "EDIT" : "NEW"}</span>
            <h2 id="schedule-editor-title">
              {schedule ? "Edit schedule" : "Add schedule"}
            </h2>
          </div>
          <button
            aria-label="Close schedule editor"
            className="show-editor__close"
            disabled={saving}
            onClick={onCancel}
            type="button"
          >
            ×
          </button>
        </div>
        {error && <div className="admin-alert" role="alert">{error}</div>}
        <form className="schedule-editor__form" onSubmit={handleSubmit}>
          <label className="admin-field" htmlFor="schedule-show">
            <span>Show *</span>
            <select
              id="schedule-show"
              onChange={(event) => changeValue("showId", event.target.value)}
              required
              value={values.showId}
            >
              <option value="">Select an existing show</option>
              {shows.map((show) => (
                <option key={show.id} value={show.id}>
                  {show.title} · {show.status}
                  {show.presenterName ? ` · ${show.presenterName}` : ""}
                </option>
              ))}
            </select>
            {shows.length === 0 && (
              <small>No shows are available. Create a show before adding a schedule.</small>
            )}
          </label>
          <fieldset className="schedule-editor__days">
            <legend>Broadcast days *</legend>
            {weekdays.map((day) => (
              <label key={day.value}>
                <input
                  checked={values.days.includes(day.value)}
                  onChange={() => toggleDay(day.value)}
                  type="checkbox"
                />
                {day.shortLabel}
              </label>
            ))}
            {values.days.length === 0 && (
              <small>Select at least one broadcast day.</small>
            )}
          </fieldset>
          <div className="schedule-editor__times">
            <label className="admin-field" htmlFor="schedule-start">
              <span>Start time *</span>
              <input
                id="schedule-start"
                onChange={(event) => changeValue("startTime", event.target.value)}
                required
                type="time"
                value={values.startTime}
              />
            </label>
            <label className="admin-field" htmlFor="schedule-end">
              <span>End time</span>
              <input
                id="schedule-end"
                onChange={(event) => changeValue("endTime", event.target.value)}
                type="time"
                value={values.endTime}
              />
              <small>Leave blank if the slot duration is not known.</small>
            </label>
          </div>
          <label className="admin-field" htmlFor="schedule-timezone">
            <span>Timezone *</span>
            <input
              id="schedule-timezone"
              maxLength={100}
              onChange={(event) => changeValue("timezone", event.target.value)}
              required
              value={values.timezone}
            />
          </label>
          {schedule && (
            <label className="schedule-editor__active">
              <input
                checked={values.isActive}
                onChange={(event) => changeValue("isActive", event.target.checked)}
                type="checkbox"
              />
              Active schedule
            </label>
          )}
          {warnings.length > 0 && (
            <div className="admin-alert schedule-editor__warning" role="status">
              <strong>Potential schedule overlap</strong>
              <ul>
                {warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
              <small>
                Overlap checks compare active slots in the same timezone. Slots
                without an end time cannot be checked.
              </small>
            </div>
          )}
          <div className="schedule-editor__actions">
            <button
              className="show-management__refresh"
              disabled={saving}
              onClick={onCancel}
              type="button"
            >
              Cancel
            </button>
            <button
              className="admin-button"
              disabled={saving || shows.length === 0}
              type="submit"
            >
              {saving ? "Saving…" : "Save schedule"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function validateSchedule(values) {
  const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (!values.showId) return "Select an existing show.";
  if (!values.days.length) return "Select at least one broadcast day.";
  if (!timePattern.test(values.startTime)) return "Enter a valid start time.";
  if (values.endTime && !timePattern.test(values.endTime)) {
    return "Enter a valid end time.";
  }
  if (values.endTime === values.startTime) {
    return "The end time must be different from the start time.";
  }
  if (!values.timezone.trim()) return "Enter a timezone.";
  if (values.timezone.trim().length > 100) {
    return "The timezone must be 100 characters or fewer.";
  }
  return "";
}

function findScheduleOverlaps(candidate, schedules, excludeId) {
  if (!candidate.isActive || !candidate.endTime) return [];
  const candidateSegments = getScheduleSegments(candidate);
  const warnings = new Set();

  schedules.forEach((existing) => {
    if (
      existing.id === excludeId ||
      !existing.isActive ||
      !existing.endTime ||
      existing.timezone !== candidate.timezone.trim()
    ) {
      return;
    }

    const existingSegments = getScheduleSegments(existing);
    candidateSegments.forEach((candidateSegment) => {
      existingSegments.forEach((existingSegment) => {
        if (
          candidateSegment.day === existingSegment.day &&
          candidateSegment.start < existingSegment.end &&
          existingSegment.start < candidateSegment.end
        ) {
          const day = weekdays.find((item) => item.value === candidateSegment.day);
          warnings.add(
            `${day?.label}: overlaps with "${existing.show?.title || "another show"}"`,
          );
        }
      });
    });
  });

  return [...warnings];
}

function getScheduleSegments(schedule) {
  const start = timeToMinutes(schedule.startTime);
  const end = timeToMinutes(schedule.endTime);
  const overnight = end < start;
  const segments = [];

  schedule.days.forEach((day) => {
    if (overnight) {
      segments.push({ day, start, end: 1440 });
      segments.push({
        day: day === 7 ? 1 : day + 1,
        start: 0,
        end,
      });
    } else {
      segments.push({ day, start, end });
    }
  });

  return segments;
}

function timeToMinutes(value) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function formatOverlapConfirmation(warnings) {
  return `Potential overlap detected:\n${warnings.join("\n")}\n\nSave this schedule anyway?`;
}

function getNextSlotOrder(schedules, showId) {
  return (
    schedules
      .filter((schedule) => schedule.showId === showId)
      .reduce((highest, schedule) => Math.max(highest, schedule.slotOrder), -1) + 1
  );
}

function formatDays(days) {
  return weekdays
    .filter((day) => days.includes(day.value))
    .map((day) => day.shortLabel)
    .join(", ");
}

function formatTimeRange(schedule) {
  if (!schedule.endTime) {
    return `${schedule.startTime} · ${schedule.timezone}`;
  }
  const overnight = schedule.endTime < schedule.startTime ? " (next day)" : "";
  return `${schedule.startTime}–${schedule.endTime}${overnight} · ${schedule.timezone}`;
}

function getErrorMessage(error, fallback) {
  return typeof error?.message === "string" && error.message.trim()
    ? error.message
    : fallback;
}
