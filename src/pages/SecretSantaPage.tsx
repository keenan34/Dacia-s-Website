import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Calendar, Check, Lock, Settings2, Unlock } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { DelayedFallback } from "@/components/DelayedFallback";
import { Input } from "@/components/Input";
import { PageTransition } from "@/components/PageTransition";
import { useAuth } from "@/features/auth/AuthContext";
import {
  fetchSecretSantaBundle,
  joinSecretSanta,
  leaveSecretSanta,
  lockEventDate,
  saveWishlist,
  SECRET_SANTA_QUERY_KEY,
  setDateAvailability,
  updateEventSettings,
} from "@/features/secret-santa/api";
import {
  formatDisplayDate,
  formatSlot,
  getMonthGrids,
  groupAvailabilityByDate,
  pickDominantSlot,
  rankBestDates,
  summarizeOverlapSlots,
} from "@/features/secret-santa/calendarUtils";
import type {
  AvailabilitySlot,
  SecretSantaBundle,
} from "@/features/secret-santa/types";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const SLOTS: Array<{ value: AvailabilitySlot; label: string }> = [
  { value: "all_day", label: "All day" },
  { value: "afternoon", label: "Afternoon" },
  { value: "evening", label: "Evening" },
];

export function SecretSantaPage() {
  const { user, isAdmin } = useAuth();
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<"mark" | "inspect">("mark");
  const [selectedSlot, setSelectedSlot] = useState<AvailabilitySlot>("all_day");
  const [inspectedDate, setInspectedDate] = useState<string | null>(null);
  const [wishlistDraft, setWishlistDraft] = useState("");
  const [wishlistSaved, setWishlistSaved] = useState(false);
  const [editingSettings, setEditingSettings] = useState(false);

  const [titleDraft, setTitleDraft] = useState("");
  const [budgetDraft, setBudgetDraft] = useState("");
  const [locationDraft, setLocationDraft] = useState("");
  const [startDraft, setStartDraft] = useState("");
  const [endDraft, setEndDraft] = useState("");
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: SECRET_SANTA_QUERY_KEY,
    queryFn: fetchSecretSantaBundle,
  });

  const event = data?.event ?? null;
  const participants = data?.participants ?? [];
  const availability = data?.availability ?? [];
  const profilesById = data?.profilesById ?? {};

  const myParticipation = useMemo(
    () => participants.find((p) => p.user_id === user?.id) ?? null,
    [participants, user?.id],
  );

  useEffect(() => {
    setWishlistDraft(myParticipation?.wishlist ?? "");
  }, [myParticipation?.wishlist]);

  useEffect(() => {
    if (!event) return;
    setTitleDraft(event.title);
    setBudgetDraft(event.budget_label);
    setLocationDraft(event.location_note);
    setStartDraft(event.window_start);
    setEndDraft(event.window_end);
  }, [event]);

  const myAvailabilityByDate = useMemo(() => {
    const map: Record<string, AvailabilitySlot> = {};
    for (const row of availability) {
      if (row.user_id === user?.id) {
        map[row.available_date] = row.slot;
      }
    }
    return map;
  }, [availability, user?.id]);

  const groupedByDate = useMemo(
    () => groupAvailabilityByDate(availability),
    [availability],
  );

  const bestDates = useMemo(() => rankBestDates(availability, 5), [availability]);

  const monthGrids = useMemo(
    () => (event ? getMonthGrids(event.window_start, event.window_end) : []),
    [event],
  );

  const participantCount = Math.max(participants.length, 1);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: SECRET_SANTA_QUERY_KEY });

  const joinMutation = useMutation({
    mutationFn: joinSecretSanta,
    onSuccess: () => void invalidate(),
  });

  const leaveMutation = useMutation({
    mutationFn: leaveSecretSanta,
    onSuccess: () => void invalidate(),
  });

  const wishlistMutation = useMutation({
    mutationFn: saveWishlist,
    onSuccess: () => {
      setWishlistSaved(true);
      window.setTimeout(() => setWishlistSaved(false), 2000);
      void invalidate();
    },
  });

  const toggleDateMutation = useMutation({
    mutationFn: setDateAvailability,
    onMutate: async (vars) => {
      await queryClient.cancelQueries({ queryKey: SECRET_SANTA_QUERY_KEY });
      const previous = queryClient.getQueryData<SecretSantaBundle>(
        SECRET_SANTA_QUERY_KEY,
      );

      if (previous) {
        const filtered = previous.availability.filter(
          (row) =>
            !(row.user_id === vars.userId && row.available_date === vars.date),
        );
        const nextAvailability =
          vars.slot === null
            ? filtered
            : [
                ...filtered,
                {
                  event_id: vars.eventId,
                  user_id: vars.userId,
                  available_date: vars.date,
                  slot: vars.slot,
                  updated_at: new Date().toISOString(),
                },
              ];
        queryClient.setQueryData<SecretSantaBundle>(SECRET_SANTA_QUERY_KEY, {
          ...previous,
          availability: nextAvailability,
        });
      }

      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(SECRET_SANTA_QUERY_KEY, ctx.previous);
      }
    },
    onSettled: () => void invalidate(),
  });

  const settingsMutation = useMutation({
    mutationFn: updateEventSettings,
    onSuccess: () => {
      setEditingSettings(false);
      setSettingsError(null);
      void invalidate();
    },
  });

  const lockMutation = useMutation({
    mutationFn: lockEventDate,
    onSuccess: () => void invalidate(),
  });

  async function handleDateTap(iso: string) {
    if (!event || !user) return;

    if (mode === "inspect") {
      setInspectedDate((prev) => (prev === iso ? null : iso));
      return;
    }

    if (!myParticipation) {
      await joinMutation.mutateAsync({ eventId: event.id, userId: user.id });
    }

    const currentSlot = myAvailabilityByDate[iso];
    const nextSlot = currentSlot === selectedSlot ? null : selectedSlot;

    toggleDateMutation.mutate({
      eventId: event.id,
      userId: user.id,
      date: iso,
      slot: nextSlot,
    });
  }

  function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!event) return;
    if (!titleDraft.trim()) {
      setSettingsError("Title is required.");
      return;
    }
    if (endDraft < startDraft) {
      setSettingsError("End date must be on or after start date.");
      return;
    }
    setSettingsError(null);
    settingsMutation.mutate({
      eventId: event.id,
      title: titleDraft,
      budget_label: budgetDraft,
      location_note: locationDraft,
      window_start: startDraft,
      window_end: endDraft,
    });
  }

  const inspectedSummary = inspectedDate ? groupedByDate[inspectedDate] : null;
  const mySelectedCount = Object.keys(myAvailabilityByDate).length;

  return (
    <PageTransition className="space-y-12 sm:space-y-14">
      {isLoading ? (
        <DelayedFallback delayMs={250}>
          <p className="text-sm text-muted">Loading Secret Santa...</p>
        </DelayedFallback>
      ) : error ? (
        <div
          role="alert"
          className="border border-danger bg-surface p-5 text-sm text-danger"
        >
          Could not load Secret Santa. Make sure you ran{" "}
          <code className="font-mono text-text">supabase/secret_santa.sql</code>{" "}
          in Supabase SQL Editor.
        </div>
      ) : !event ? (
        <div className="border border-border bg-surface p-5 text-sm text-muted">
          No Secret Santa event found yet. Run{" "}
          <code className="font-mono text-text">supabase/secret_santa.sql</code>{" "}
          in Supabase SQL Editor to seed the 2026 event.
        </div>
      ) : (
        <>
          <section className="space-y-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="space-y-2">
                <h1 className="text-3xl font-semibold text-text sm:text-4xl">
                  {event.title}
                </h1>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted">
                  <span>Budget: {event.budget_label || "TBD"}</span>
                  <span>Location: {event.location_note || "TBD"}</span>
                  <span className="font-mono text-xs tabular-nums">
                    {participants.length} in
                  </span>
                </div>
              </div>

              {isAdmin ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setEditingSettings((prev) => !prev)}
                  className="w-full sm:w-auto"
                >
                  <Settings2 className="h-4 w-4" aria-hidden="true" />
                  <span>{editingSettings ? "Close settings" : "Edit event"}</span>
                </Button>
              ) : null}
            </div>

            {event.locked_date ? (
              <div className="flex flex-col justify-between gap-4 border border-accent bg-surface p-5 sm:flex-row sm:items-center">
                <div className="flex items-center gap-3">
                  <Lock className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-text">
                      Confirmed date: {formatDisplayDate(event.locked_date)}
                      {event.locked_slot
                        ? ` · ${formatSlot(event.locked_slot)}`
                        : ""}
                    </p>
                    <p className="text-xs text-muted">
                      Locked by owner. Name draw opens next.
                    </p>
                  </div>
                </div>

                {isAdmin ? (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={lockMutation.isPending}
                    onClick={() =>
                      lockMutation.mutate({
                        eventId: event.id,
                        lockedDate: null,
                        lockedSlot: null,
                      })
                    }
                    className="w-full sm:w-auto"
                  >
                    <Unlock className="h-4 w-4" aria-hidden="true" />
                    <span>Unlock</span>
                  </Button>
                ) : null}
              </div>
            ) : null}

            <AnimatePresence initial={false}>
              {editingSettings && isAdmin ? (
                <motion.form
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  onSubmit={handleSaveSettings}
                  className="overflow-hidden border border-border bg-surface p-5 sm:p-6"
                >
                  <div className="space-y-5">
                    <h2 className="text-base font-semibold text-text">
                      Event settings
                    </h2>

                    <div className="grid gap-4 sm:grid-cols-3">
                      <Input
                        label="Title"
                        value={titleDraft}
                        onChange={(e) => setTitleDraft(e.target.value)}
                      />
                      <Input
                        label="Budget"
                        value={budgetDraft}
                        onChange={(e) => setBudgetDraft(e.target.value)}
                        placeholder="$30 - $50"
                      />
                      <Input
                        label="Location"
                        value={locationDraft}
                        onChange={(e) => setLocationDraft(e.target.value)}
                        placeholder="TBD"
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Input
                        label="Window start"
                        type="date"
                        value={startDraft}
                        onChange={(e) => setStartDraft(e.target.value)}
                      />
                      <Input
                        label="Window end"
                        type="date"
                        value={endDraft}
                        onChange={(e) => setEndDraft(e.target.value)}
                      />
                    </div>

                    {settingsError ? (
                      <p role="alert" className="text-sm text-danger">
                        {settingsError}
                      </p>
                    ) : null}

                    <div className="flex flex-col gap-3 sm:flex-row">
                      <Button
                        type="submit"
                        variant="primary"
                        isLoading={settingsMutation.isPending}
                        className="w-full sm:w-auto"
                      >
                        Save settings
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setEditingSettings(false)}
                        className="w-full sm:w-auto"
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                </motion.form>
              ) : null}
            </AnimatePresence>
          </section>

          <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-8">
            <section className="space-y-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold text-text">
                    Availability calendar
                  </h2>
                  <p className="text-sm text-muted">
                    {mode === "mark"
                      ? myParticipation
                          ? "Tap dates you're free. Tap again to remove."
                          : "Tap dates you're free. Marking a date adds you to Secret Santa."
                      : "Tap any date to see who is free."}
                  </p>
                </div>

                <div className="grid grid-cols-2 border border-border bg-surface sm:inline-grid">
                  {(
                    [
                      { id: "mark", label: "Mark dates" },
                      { id: "inspect", label: "Inspect" },
                    ] as const
                  ).map((tab) => {
                    const active = mode === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setMode(tab.id)}
                        className={`relative min-h-[44px] cursor-pointer px-4 py-2 text-sm font-medium transition-colors duration-150 sm:min-h-0 ${
                          active ? "text-bg" : "text-muted hover:text-text"
                        }`}
                      >
                        {active ? (
                          <motion.span
                            layoutId="ss-mode-indicator"
                            transition={{
                              duration: 0.18,
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            className="absolute inset-0 bg-text"
                          />
                        ) : null}
                        <span className="relative z-10">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <AnimatePresence initial={false}>
                {mode === "mark" ? (
                  <motion.div
                    key="slot-bar"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                    className="flex flex-col justify-between gap-3 border border-border bg-surface p-4 sm:flex-row sm:items-center"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="mr-1 text-xs text-muted">
                        Time slot:
                      </span>
                      {SLOTS.map((slot) => {
                        const active = selectedSlot === slot.value;
                        return (
                          <button
                            key={slot.value}
                            type="button"
                            onClick={() => setSelectedSlot(slot.value)}
                            className={`relative min-h-[40px] cursor-pointer border px-3 py-1.5 text-xs font-medium transition-colors duration-150 sm:min-h-0 ${
                              active
                                ? "border-accent text-accent-text"
                                : "border-border bg-bg text-muted hover:border-border-strong hover:text-text"
                            }`}
                          >
                            {active ? (
                              <motion.span
                                layoutId="ss-slot-indicator"
                                transition={{
                                  duration: 0.18,
                                  ease: [0.22, 1, 0.36, 1],
                                }}
                                className="absolute inset-0 bg-accent"
                              />
                            ) : null}
                            <span className="relative z-10">{slot.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <span className="font-mono text-xs tabular-nums text-muted">
                      You selected {mySelectedCount}{" "}
                      {mySelectedCount === 1 ? "day" : "days"}
                    </span>
                  </motion.div>
                ) : null}
              </AnimatePresence>

              <div className="space-y-8">
                {monthGrids.map((grid) => (
                  <div
                    key={grid.key}
                    className="space-y-3 border border-border bg-surface p-4 sm:p-6"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-semibold text-text">
                        {grid.label}
                      </h3>
                      <Calendar
                        className="h-4 w-4 text-muted"
                        aria-hidden="true"
                      />
                    </div>

                    <div className="grid grid-cols-7 gap-1 sm:gap-2">
                      {WEEKDAYS.map((day) => (
                        <div
                          key={day}
                          className="py-1 text-center font-mono text-xs text-muted"
                        >
                          {day}
                        </div>
                      ))}

                      {grid.cells.map((cell, idx) => {
                        if (!cell) {
                          return (
                            <div
                              key={`${grid.key}-empty-${idx}`}
                              className="min-h-[54px] sm:min-h-[68px]"
                            />
                          );
                        }

                        const mySlot = myAvailabilityByDate[cell.iso];
                        const summary = groupedByDate[cell.iso];
                        const count = summary?.count ?? 0;
                        const isLocked = event.locked_date === cell.iso;
                        const isInspected = inspectedDate === cell.iso;
                        const fillPercent = Math.min(
                          100,
                          Math.round((count / participantCount) * 100),
                        );

                        return (
                          <button
                            key={cell.iso}
                            type="button"
                            disabled={!cell.inWindow}
                            onClick={() => void handleDateTap(cell.iso)}
                            aria-label={`${formatDisplayDate(cell.iso)}, ${count} free${mySlot ? `, you selected ${formatSlot(mySlot)}` : ""}`}
                            className={`relative flex min-h-[54px] flex-col justify-between border p-1.5 text-left transition-colors duration-150 sm:min-h-[68px] sm:p-2 ${
                              !cell.inWindow
                                ? "cursor-not-allowed border-transparent bg-bg text-muted opacity-30"
                                : isLocked
                                  ? "cursor-pointer border-accent bg-surface-hover text-text"
                                  : isInspected
                                    ? "cursor-pointer border-text bg-surface-hover text-text"
                                    : mySlot
                                      ? "cursor-pointer border-text bg-bg text-text"
                                      : "cursor-pointer border-border bg-bg text-text hover:border-border-strong hover:bg-surface-hover"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1">
                              <span className="font-mono text-xs font-medium tabular-nums">
                                {cell.day}
                              </span>
                              {mySlot ? (
                                <span
                                  className="h-1.5 w-1.5 bg-accent"
                                  title={`You: ${formatSlot(mySlot)}`}
                                />
                              ) : null}
                            </div>

                            <div className="space-y-1">
                              {count > 0 ? (
                                <span className="block font-mono text-[10px] tabular-nums text-muted sm:text-xs">
                                  {count}/{participants.length || count}
                                </span>
                              ) : (
                                <span className="block text-[10px] text-transparent sm:text-xs">
                                  0
                                </span>
                              )}
                              <div className="h-1 w-full bg-surface">
                                {count > 0 ? (
                                  <div
                                    className="h-full bg-accent transition-all duration-150"
                                    style={{ width: `${fillPercent}%` }}
                                  />
                                ) : null}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {inspectedDate ? (
                <div className="space-y-4 border border-border-strong bg-surface p-5">
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="text-base font-semibold text-text">
                      {formatDisplayDate(inspectedDate)}
                    </h3>
                    <span className="font-mono text-xs tabular-nums text-muted">
                      {inspectedSummary?.count ?? 0} free
                    </span>
                  </div>

                  {!inspectedSummary || inspectedSummary.entries.length === 0 ? (
                    <p className="text-sm text-muted">
                      Nobody marked this day yet.
                    </p>
                  ) : (
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {inspectedSummary.entries.map((entry) => {
                        const p = profilesById[entry.userId];
                        const name = p?.display_name || p?.username || "member";
                        return (
                          <Link
                            key={entry.userId}
                            to={
                              p?.username
                                ? `/members/${encodeURIComponent(p.username)}`
                                : "/members"
                            }
                            className="flex items-center justify-between border border-border bg-bg px-3.5 py-2.5 transition-colors duration-150 hover:border-border-strong hover:bg-surface-hover"
                          >
                            <div className="flex items-center gap-2.5">
                              <Avatar
                                src={p?.avatar_url}
                                name={name}
                                size="sm"
                              />
                              <span className="text-sm text-text">{name}</span>
                            </div>
                            <span className="font-mono text-xs text-muted">
                              {formatSlot(entry.slot)}
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : null}
            </section>

            <section className="space-y-4 lg:sticky lg:top-24">
              <div className="flex items-baseline justify-between">
                <h2 className="text-lg font-semibold text-text">Best dates</h2>
                <span className="font-mono text-xs tabular-nums text-muted">
                  Top overlap
                </span>
              </div>

              {bestDates.length === 0 ? (
                <div className="border border-border bg-surface px-5 py-4 text-sm text-muted">
                  Mark dates on the calendar to see where the group overlaps.
                </div>
              ) : (
                <div className="border border-border bg-surface">
                  {bestDates.map((item) => {
                    const isLocked = event.locked_date === item.date;
                    const dominant = pickDominantSlot(item.slotCounts);
                    const overlapLabel = summarizeOverlapSlots(item.slotCounts);

                    return (
                      <div
                        key={item.date}
                        className="flex flex-col gap-4 border-b border-border p-4 last:border-b-0"
                      >
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="text-base font-semibold text-text">
                              {formatDisplayDate(item.date)}
                            </span>
                            <span className="font-mono text-xs tabular-nums text-accent">
                              {item.count}/{participants.length || item.count} free
                            </span>
                            <span className="font-mono text-xs text-muted">
                              {overlapLabel}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {item.entries.map((entry) => {
                              const p = profilesById[entry.userId];
                              const name =
                                p?.display_name || p?.username || "member";
                              return (
                                <Link
                                  key={entry.userId}
                                  to={
                                    p?.username
                                      ? `/members/${encodeURIComponent(p.username)}`
                                      : "/members"
                                  }
                                  className="flex items-center gap-2 border border-border bg-bg px-2 py-1 text-xs text-text transition-colors duration-150 hover:border-border-strong hover:bg-surface-hover"
                                >
                                  <Avatar
                                    src={p?.avatar_url}
                                    name={name}
                                    size="sm"
                                  />
                                  <span>{name}</span>
                                  <span className="font-mono text-[11px] text-muted">
                                    {formatSlot(entry.slot)}
                                  </span>
                                </Link>
                              );
                            })}
                          </div>
                        </div>

                        {isAdmin ? (
                          <Button
                            type="button"
                            variant={isLocked ? "secondary" : "primary"}
                            disabled={lockMutation.isPending}
                            onClick={() =>
                              lockMutation.mutate({
                                eventId: event.id,
                                lockedDate: isLocked ? null : item.date,
                                lockedSlot: isLocked ? null : dominant,
                              })
                            }
                            className="w-full"
                          >
                            {isLocked ? "Unlock date" : "Lock date"}
                          </Button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          <section className="space-y-6 border border-border bg-surface p-5 sm:p-7">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold text-text">
                  Wishlists
                </h2>
                <p className="text-sm text-muted">
                  {myParticipation
                    ? "Add gift ideas so your match knows what to get you."
                    : "Join to share gift ideas and see everyone's lists."}
                </p>
              </div>

              {myParticipation ? (
                <Button
                  type="button"
                  variant="danger"
                  isLoading={leaveMutation.isPending}
                  onClick={() => {
                    if (!user) return;
                    leaveMutation.mutate({
                      eventId: event.id,
                      userId: user.id,
                    });
                  }}
                  className="w-full sm:w-auto"
                >
                  Leave
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="primary"
                  isLoading={joinMutation.isPending}
                  onClick={() => {
                    if (!user) return;
                    joinMutation.mutate({
                      eventId: event.id,
                      userId: user.id,
                    });
                  }}
                  className="w-full sm:w-auto"
                >
                  Join Secret Santa
                </Button>
              )}
            </div>

            {myParticipation ? (
              <div className="space-y-3 border-t border-border pt-5">
                <label
                  htmlFor="wishlist-input"
                  className="block text-sm font-medium text-text"
                >
                  Your wishlist / gift notes
                </label>
                <textarea
                  id="wishlist-input"
                  rows={2}
                  value={wishlistDraft}
                  onChange={(e) => setWishlistDraft(e.target.value)}
                  placeholder="Sizes, interests, favorite brands, or anything to avoid..."
                  className="w-full rounded-base border border-border bg-bg px-3.5 py-2.5 text-base text-text placeholder:text-muted transition-colors duration-150 hover:border-border-strong focus:border-text focus:outline-none sm:text-sm"
                />
                <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
                  <Button
                    type="button"
                    variant="secondary"
                    isLoading={wishlistMutation.isPending}
                    onClick={() => {
                      if (!user) return;
                      wishlistMutation.mutate({
                        eventId: event.id,
                        userId: user.id,
                        wishlist: wishlistDraft,
                      });
                    }}
                    className="w-full sm:w-auto"
                  >
                    Save wishlist
                  </Button>
                  {wishlistSaved ? (
                    <span className="inline-flex items-center gap-1.5 text-sm text-text">
                      <Check className="h-4 w-4 text-accent" aria-hidden="true" />
                      Saved
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="space-y-3 border-t border-border pt-5">
              <div className="flex items-baseline justify-between">
                <h3 className="text-sm font-medium text-text">Who&apos;s in</h3>
                <span className="font-mono text-xs tabular-nums text-muted">
                  {participants.length} total
                </span>
              </div>

              {participants.length === 0 ? (
                <p className="text-sm text-muted">
                  No one has joined yet. Be the first.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {participants.map((p) => {
                    const name = p.profile.display_name || p.profile.username;
                    return (
                      <Link
                        key={p.user_id}
                        to={`/members/${encodeURIComponent(p.profile.username)}`}
                        className="group flex items-start gap-3 border border-border bg-bg p-3.5 transition-colors duration-150 hover:border-border-strong hover:bg-surface-hover"
                      >
                        <Avatar
                          src={p.profile.avatar_url}
                          name={name}
                          size="md"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="truncate text-sm font-medium text-text transition-colors duration-150 group-hover:text-accent">
                            {name}
                          </p>
                          <p className="text-xs leading-5 text-muted">
                            {p.wishlist ? p.wishlist : "No wishlist added yet"}
                          </p>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </PageTransition>
  );
}
