import { describe, expect, it } from "vitest";
import {
  hasSameGuestContinuation,
  openTurnoverTaskIdsToCancel,
  planPlace,
  type LinenStay,
  type LinenTask,
} from "@/lib/linen-cycle";

const place = { roomId: "r1", bedId: "bed-1", label: "1/01" };

function stay(partial: Partial<LinenStay> & Pick<LinenStay, "id" | "checkIn" | "checkOut">): LinenStay {
  return {
    identity: "guest:g1",
    name: "Иван",
    roomId: "r1",
    bedId: "bed-1",
    occupied: false,
    skipWeekly: false,
    ...partial,
  };
}

function task(partial: Partial<LinenTask> & Pick<LinenTask, "id" | "createdOn">): LinenTask {
  return {
    roomId: "r1",
    bedId: "bed-1",
    category: "scheduled",
    status: "done",
    resetsCycle: true,
    dueOn: null,
    completedOn: partial.createdOn,
    ...partial,
  };
}

describe("linen cycle on a bed", () => {
  it("continues the same guest across a new booking without an empty night", () => {
    const stays = [
      stay({ id: "old", checkIn: "2026-11-01", checkOut: "2026-11-20", occupied: false }),
      stay({ id: "new", checkIn: "2026-11-20", checkOut: "2026-12-20", occupied: true }),
    ];
    const tasks = [task({ id: "done", createdOn: "2026-11-15", completedOn: "2026-11-15" })];
    const plan = planPlace(place, stays, tasks, "2026-11-20");
    expect(plan.turnoverDue).toBe(false);
    expect(plan.nextDue).toBe("2026-11-22");
    expect(plan.need).toBeNull();
  });

  it("requires a linen change when another person takes the bed the same day", () => {
    const stays = [
      stay({ id: "old", identity: "guest:a", name: "Анна", checkIn: "2026-11-01", checkOut: "2026-11-20" }),
      stay({ id: "new", identity: "guest:b", name: "Борис", checkIn: "2026-11-20", checkOut: "2026-12-01", occupied: true }),
    ];
    const plan = planPlace(place, stays, [], "2026-11-20");
    expect(plan.turnoverDue).toBe(true);
    expect(plan.need).toEqual({ kind: "turnover", dueOn: "2026-11-20" });
  });

  it("starts seven days from check-in after the turnover linen was done", () => {
    const stays = [
      stay({ id: "old", identity: "guest:a", name: "Анна", checkIn: "2026-11-01", checkOut: "2026-11-20" }),
      stay({ id: "new", identity: "guest:b", name: "Борис", checkIn: "2026-11-20", checkOut: "2026-12-10", occupied: true }),
    ];
    const tasks = [
      task({
        id: "out",
        category: "checkout",
        createdOn: "2026-11-20",
        completedOn: "2026-11-20",
        stayId: "old",
      }),
    ];
    const plan = planPlace(place, stays, tasks, "2026-11-20");
    expect(plan.turnoverDue).toBe(false);
    expect(plan.nextDue).toBe("2026-11-27");
    expect(plan.need).toBeNull();
  });

  it("keeps an overdue date until the change is marked done", () => {
    const stays = [stay({ id: "b", checkIn: "2026-11-01", checkOut: "2026-12-01", occupied: true })];
    const tasks = [task({ id: "done", createdOn: "2026-11-01", completedOn: "2026-11-01" })];
    const plan = planPlace(place, stays, tasks, "2026-11-20");
    expect(plan.nextDue).toBe("2026-11-08");
    expect(plan.overdue).toBe(true);
    expect(plan.need).toEqual({ kind: "scheduled", dueOn: "2026-11-08" });
  });

  it("does not move the next date when an extra change does not reset the cycle", () => {
    const stays = [stay({ id: "b", checkIn: "2026-11-01", checkOut: "2026-12-01", occupied: true })];
    const tasks = [
      task({ id: "base", createdOn: "2026-11-08", completedOn: "2026-11-08" }),
      task({ id: "extra", createdOn: "2026-11-10", completedOn: "2026-11-10", resetsCycle: false }),
    ];
    const plan = planPlace(place, stays, tasks, "2026-11-10");
    expect(plan.nextDue).toBe("2026-11-15");
  });

  it("starts seven days on the new bed from the move, not from the old check-in", () => {
    const stays = [stay({ id: "b", checkIn: "2026-10-01", checkOut: "2026-12-01", occupied: true })];
    const tasks = [
      task({
        id: "move",
        category: "relocation",
        roomId: "r-old",
        bedId: "bed-old",
        bookingId: "b",
        createdOn: "2026-11-20",
        completedOn: null,
        status: "pending",
      }),
    ];
    const plan = planPlace(place, stays, tasks, "2026-11-20");
    expect(plan.nextDue).toBe("2026-11-27");
    expect(plan.need).toBeNull();
  });

  it("uses the checkout date when the guest leaves before seven days", () => {
    const stays = [stay({ id: "b", checkIn: "2026-11-29", checkOut: "2026-12-01", occupied: true })];
    const before = planPlace(place, stays, [], "2026-11-29");
    expect(before.nextDue).toBe("2026-12-01");
    expect(before.need).toBeNull();

    const leaving = planPlace(place, stays, [], "2026-12-01");
    expect(leaving.nextDue).toBe("2026-12-01");
    expect(leaving.need).toEqual({ kind: "departure", dueOn: "2026-12-01" });
  });

  it("moves the next date from checkout to the weekly day when the stay is extended past it", () => {
    const stays = [stay({ id: "b", checkIn: "2026-11-29", checkOut: "2026-12-20", occupied: true })];
    const plan = planPlace(place, stays, [], "2026-12-01");
    expect(plan.nextDue).toBe("2026-12-06");
    expect(plan.need).toBeNull();
  });

  it("keeps the next date on the new checkout when it is still inside seven days", () => {
    const stays = [stay({ id: "b", checkIn: "2026-11-29", checkOut: "2026-12-04", occupied: true })];
    const plan = planPlace(place, stays, [], "2026-12-01");
    expect(plan.nextDue).toBe("2026-12-04");
    expect(plan.need).toBeNull();
  });

  it("leaves today's checkout list when the same guest already has the next booking", () => {
    const stays = [
      stay({ id: "old", checkIn: "2026-11-29", checkOut: "2026-12-01", occupied: true }),
      stay({ id: "next", checkIn: "2026-12-01", checkOut: "2026-12-20", occupied: false }),
    ];
    const plan = planPlace(place, stays, [], "2026-12-01");
    expect(plan.nextDue).toBe("2026-12-06");
    expect(plan.need).toBeNull();
  });

  it("drops the checkout task once the bed was already changed", () => {
    const stays = [stay({ id: "b", checkIn: "2026-11-29", checkOut: "2026-12-01", occupied: true })];
    const tasks = [
      task({
        id: "done",
        createdOn: "2026-12-01",
        status: "done",
        category: "checkout",
        dueOn: "2026-12-01",
        completedOn: "2026-12-01",
        resetsCycle: true,
      }),
    ];
    const plan = planPlace(place, stays, tasks, "2026-12-01");
    expect(plan.nextDue).toBeNull();
    expect(plan.need).toBeNull();
  });

  it("skips the weekly cycle for an organization that turned it off", () => {
    const stays = [
      stay({
        id: "org",
        identity: "org:o1",
        name: "Завод",
        checkIn: "2026-10-01",
        checkOut: "2026-12-01",
        occupied: true,
        skipWeekly: true,
      }),
    ];
    const plan = planPlace(place, stays, [], "2026-11-20");
    expect(plan.nextDue).toBe("2026-12-01");
    expect(plan.need).toBeNull();
    const leaving = planPlace(place, stays, [], "2026-12-01");
    expect(leaving.need).toEqual({ kind: "departure", dueOn: "2026-12-01" });
  });
});

describe("same guest continuation", () => {
  const leaving = stay({ id: "old", checkIn: "2026-11-01", checkOut: "2026-11-20", occupied: true });

  it("sees the next booking of the same guest", () => {
    const next = stay({ id: "new", checkIn: "2026-11-20", checkOut: "2026-12-20" });
    expect(hasSameGuestContinuation(leaving, [leaving, next])).toBe(true);
  });

  it("does not treat another person as a continuation", () => {
    const next = stay({ id: "new", identity: "guest:other", name: "Пётр", checkIn: "2026-11-20", checkOut: "2026-12-20" });
    expect(hasSameGuestContinuation(leaving, [leaving, next])).toBe(false);
  });

  it("cancels an open checkout task when the same guest checks in again", () => {
    const incoming = stay({ id: "new", checkIn: "2026-11-20", checkOut: "2026-12-20", occupied: true });
    const tasks = [
      task({
        id: "out",
        category: "checkout",
        status: "pending",
        createdOn: "2026-11-20",
        completedOn: null,
        stayId: "old",
      }),
    ];
    expect(openTurnoverTaskIdsToCancel(incoming, [leaving, incoming], tasks)).toEqual(["out"]);
  });
});
