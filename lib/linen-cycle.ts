import { mskAddDays, mskDateKey } from "@/lib/msk-time";

export const LINEN_EVERY_DAYS = 7;

export type LinenStay = {
  id: string;
  /** guest:<id> или org:<id>. Без карточки гостя бронь сама по себе. */
  identity: string;
  name: string;
  roomId: string;
  bedId: string | null;
  checkIn: string;
  checkOut: string;
  occupied: boolean;
  skipWeekly: boolean;
};

export type LinenTask = {
  id: string;
  roomId: string | null;
  bedId: string | null;
  bookingId?: string | null;
  /** Бронь или размещение организации, с которого уходят. */
  stayId?: string | null;
  category: "checkout" | "relocation" | "scheduled";
  status: "pending" | "in_progress" | "done";
  resetsCycle: boolean;
  dueOn: string | null;
  completedOn: string | null;
  createdOn: string;
};

export type LinenPlace = {
  roomId: string;
  bedId: string | null;
  label: string;
};

export type LinenNeed =
  | { kind: "turnover"; dueOn: string }
  | { kind: "departure"; dueOn: string }
  | { kind: "scheduled"; dueOn: string };

export type LinenPlacePlan = {
  roomId: string;
  bedId: string | null;
  label: string;
  occupantName: string | null;
  stayFrom: string | null;
  stayTo: string | null;
  /** Дата следующего перестила. null — место свободно или бельё на выезд уже сменили. */
  nextDue: string | null;
  overdue: boolean;
  /** Смена жильца: бельё надо сменить сейчас, семь дней ещё не пошли. */
  turnoverDue: boolean;
  need: LinenNeed | null;
  /** Чья бронь создала смену белья, если это выезд другого человека. */
  turnoverStayId: string | null;
};

function placeKey(roomId: string, bedId: string | null | undefined): string {
  return bedId ? `bed:${bedId}` : `room:${roomId}`;
}

function samePlace(
  a: { roomId: string | null; bedId: string | null | undefined },
  roomId: string,
  bedId: string | null
): boolean {
  if (bedId) return a.bedId === bedId;
  return !a.bedId && a.roomId === roomId;
}

function noEmptyNight(prevCheckOut: string, nextCheckIn: string): boolean {
  return nextCheckIn <= prevCheckOut;
}

function onPlace(stay: LinenStay, roomId: string, bedId: string | null): boolean {
  return samePlace(stay, roomId, bedId);
}

function taskOnPlace(task: LinenTask, roomId: string, bedId: string | null): boolean {
  return samePlace(task, roomId, bedId);
}

function isOpen(task: LinenTask): boolean {
  return task.status === "pending" || task.status === "in_progress";
}

function isTurnover(task: LinenTask): boolean {
  return task.category === "checkout" || task.category === "relocation";
}

function turnoverDoneBetween(tasks: LinenTask[], roomId: string, bedId: string | null, from: string, to: string): boolean {
  return tasks.some(
    (task) =>
      taskOnPlace(task, roomId, bedId) &&
      task.status === "done" &&
      task.resetsCycle &&
      isTurnover(task) &&
      task.completedOn != null &&
      task.completedOn >= from &&
      task.completedOn <= to
  );
}

function latestOpenLinen(tasks: LinenTask[], roomId: string, bedId: string | null): LinenTask | null {
  const open = tasks.filter((task) => taskOnPlace(task, roomId, bedId) && isOpen(task));
  open.sort((a, b) => (b.createdOn || "").localeCompare(a.createdOn || ""));
  return open[0] ?? null;
}

/** Выезд с учётом следующей брони того же гостя без пустой ночи, даже если её ещё не заселили. */
function continuedCheckOut(current: LinenStay, stays: LinenStay[], tasks: LinenTask[]): string {
  let end = current.checkOut;
  let cursor = current;
  const seen = new Set<string>([current.id]);
  for (;;) {
    const next = stays
      .filter(
        (stay) =>
          !seen.has(stay.id) &&
          onPlace(stay, current.roomId, current.bedId) &&
          stay.identity === cursor.identity &&
          noEmptyNight(cursor.checkOut, stay.checkIn) &&
          stay.checkOut > end &&
          !turnoverDoneBetween(tasks, current.roomId, current.bedId, cursor.checkOut, stay.checkIn)
      )
      .sort((a, b) => a.checkIn.localeCompare(b.checkIn))[0];
    if (!next) break;
    seen.add(next.id);
    end = next.checkOut;
    cursor = next;
  }
  return end;
}

/** Самая ранняя дата непрерывного проживания того же человека на этом месте. */
function occupationStart(current: LinenStay, stays: LinenStay[], tasks: LinenTask[]): string {
  let start = current.checkIn;
  let cursor = current;
  const seen = new Set<string>([current.id]);
  for (;;) {
    const prev = stays
      .filter(
        (stay) =>
          !seen.has(stay.id) &&
          onPlace(stay, current.roomId, current.bedId) &&
          stay.identity === cursor.identity &&
          noEmptyNight(stay.checkOut, cursor.checkIn) &&
          stay.checkIn <= cursor.checkIn &&
          !turnoverDoneBetween(tasks, current.roomId, current.bedId, stay.checkOut, cursor.checkIn)
      )
      .sort((a, b) => b.checkIn.localeCompare(a.checkIn))[0];
    if (!prev) break;
    seen.add(prev.id);
    start = prev.checkIn < start ? prev.checkIn : start;
    cursor = prev;
  }
  return start;
}

/** Когда этот жилец оказался именно на этой койке (после переселения — дата переезда). */
function arrivedOnPlace(current: LinenStay, tasks: LinenTask[], chainStart: string): string {
  const moves = tasks
    .filter(
      (task) =>
        task.bookingId === current.id &&
        task.category === "relocation" &&
        !taskOnPlace(task, current.roomId, current.bedId)
    )
    .map((task) => task.createdOn)
    .filter((day) => day >= chainStart);
  if (!moves.length) return chainStart;
  moves.sort();
  const moved = moves[moves.length - 1]!;
  return moved > chainStart ? moved : chainStart;
}

function previousStay(current: LinenStay, stays: LinenStay[]): LinenStay | null {
  const prev = stays
    .filter(
      (stay) =>
        stay.id !== current.id &&
        onPlace(stay, current.roomId, current.bedId) &&
        stay.checkOut <= current.checkIn
    )
    .sort((a, b) => b.checkOut.localeCompare(a.checkOut) || b.checkIn.localeCompare(a.checkIn));
  return prev[0] ?? null;
}

function turnoverOwed(current: LinenStay, stays: LinenStay[], tasks: LinenTask[], today: string): boolean {
  const prev = previousStay(current, stays);
  if (!prev) return false;
  const done = turnoverDoneBetween(tasks, current.roomId, current.bedId, prev.checkOut, today);
  if (done) return false;
  if (prev.identity === current.identity && noEmptyNight(prev.checkOut, current.checkIn)) return false;
  if (prev.identity === current.identity) return true;
  return true;
}

function lastResetOn(tasks: LinenTask[], roomId: string, bedId: string | null, since: string, today: string): string | null {
  const days = tasks
    .filter(
      (task) =>
        taskOnPlace(task, roomId, bedId) &&
        task.status === "done" &&
        task.resetsCycle &&
        task.completedOn != null &&
        task.completedOn >= since &&
        task.completedOn <= today
    )
    .map((task) => task.completedOn!);
  if (!days.length) return null;
  days.sort();
  return days[days.length - 1]!;
}

export function planPlace(place: LinenPlace, stays: LinenStay[], tasks: LinenTask[], today: string): LinenPlacePlan {
  const here = stays.filter((stay) => onPlace(stay, place.roomId, place.bedId));
  const living = here.filter((stay) => stay.occupied && stay.checkIn <= today);
  const current =
    living
      .filter((stay) => stay.checkOut >= today)
      .sort((a, b) => b.checkIn.localeCompare(a.checkIn))[0] ??
    living.sort((a, b) => b.checkOut.localeCompare(a.checkOut))[0] ??
    null;

  const open = latestOpenLinen(tasks, place.roomId, place.bedId);

  if (!current) {
    return {
      ...place,
      occupantName: null,
      stayFrom: null,
      stayTo: null,
      nextDue: open ? (open.dueOn ?? open.createdOn) : null,
      overdue: Boolean(open),
      turnoverDue: Boolean(open && isTurnover(open)),
      need: null,
      turnoverStayId: null,
    };
  }

  const owed = turnoverOwed(current, stays, tasks, today);
  const chainStart = occupationStart(current, stays, tasks);
  const since = arrivedOnPlace(current, tasks, chainStart);
  const reset = lastResetOn(tasks, place.roomId, place.bedId, since, today);
  const horizon = continuedCheckOut(current, stays, tasks);
  const anchor = reset ?? since;
  const weeklyDue = current.skipWeekly ? null : mskAddDays(anchor, LINEN_EVERY_DAYS);

  let nextDue: string | null = weeklyDue;
  let turnoverDue = false;
  let need: LinenNeed | null = null;
  if (owed) {
    turnoverDue = true;
    nextDue = today;
    need = { kind: "turnover", dueOn: today };
  } else if (weeklyDue && horizon <= weeklyDue) {
    if (reset && reset >= horizon) nextDue = null;
    else {
      nextDue = horizon;
      if (horizon <= today) need = { kind: "departure", dueOn: horizon };
    }
  } else if (weeklyDue) {
    nextDue = weeklyDue;
    if (weeklyDue <= today) need = { kind: "scheduled", dueOn: weeklyDue };
  } else if (reset && reset >= horizon) {
    nextDue = null;
  } else {
    nextDue = horizon;
    if (horizon <= today) need = { kind: "departure", dueOn: horizon };
  }

  const prev = previousStay(current, stays);
  return {
    ...place,
    occupantName: current.name,
    stayFrom: current.checkIn,
    stayTo: horizon,
    nextDue,
    overdue: Boolean(nextDue && nextDue < today),
    turnoverDue,
    need,
    turnoverStayId: owed ? prev?.id ?? null : null,
  };
}

export function planLinenPlaces(places: LinenPlace[], stays: LinenStay[], tasks: LinenTask[], today: string): LinenPlacePlan[] {
  return places.map((place) => planPlace(place, stays, tasks, today));
}

/** Тот же гость занимает это место дальше без пустой ночи — бельё не меняем. */
export function hasSameGuestContinuation(leaving: LinenStay, stays: LinenStay[]): boolean {
  return stays.some(
    (stay) =>
      stay.id !== leaving.id &&
      stay.identity === leaving.identity &&
      onPlace(stay, leaving.roomId, leaving.bedId) &&
      stay.checkIn <= leaving.checkOut &&
      stay.checkOut > leaving.checkIn &&
      (stay.occupied || stay.checkIn >= leaving.checkIn)
  );
}

/** Открытый перестил выезда того же гостя, если бельё ещё не меняли. */
export function openTurnoverTaskIdsToCancel(checkingIn: LinenStay, stays: LinenStay[], tasks: LinenTask[]): string[] {
  return tasks
    .filter((task) => {
      if (!isOpen(task) || !isTurnover(task)) return false;
      if (!taskOnPlace(task, checkingIn.roomId, checkingIn.bedId)) return false;
      const source = stays.find((stay) => stay.id === (task.stayId || task.bookingId));
      if (!source || source.identity !== checkingIn.identity) return false;
      return noEmptyNight(source.checkOut, checkingIn.checkIn);
    })
    .map((task) => task.id);
}

export function linenTaskCompletedOn(completedAt: Date | string | null | undefined, createdAt: Date | string, status: string): string | null {
  if (status !== "done") return null;
  const raw = completedAt ?? createdAt;
  const date = typeof raw === "string" ? new Date(raw) : raw;
  if (Number.isNaN(date.getTime())) return null;
  return mskDateKey(date);
}
