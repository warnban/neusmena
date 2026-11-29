import { describe, expect, it } from "vitest";
import { nextOrganizationRoomCheckOut, occupancyOnDate } from "@/lib/occupancy-capacity";
import type { Bed, Booking, Room } from "@/lib/types";

const TODAY = "2026-11-29";

function room(p: Partial<Room>): Room {
  return {
    id: "r1",
    hotelId: "h1",
    number: "4",
    kind: "dorm",
    status: "occupied",
    ...p,
  } as Room;
}

function bed(id: string, roomId: string): Bed {
  return { id, roomId, hotelId: "h1", label: id, status: "occupied" } as Bed;
}

function booking(): Booking {
  return {
    id: "b1",
    hotelId: "h1",
    roomId: "guest",
    bedId: "g1",
    status: "checkedin",
    checkIn: new Date("2026-11-20T12:00:00+03:00"),
    checkOut: new Date("2026-12-02T12:00:00+03:00"),
  } as Booking;
}

describe("organization beds in daily occupancy", () => {
  const dorm = room({ id: "dorm" });
  const beds = ["a", "b", "c", "d", "e", "f"].map((id) => bed(id, "dorm"));

  it("counts an active org dorm through the stay end when the room date was left behind", () => {
    const result = occupancyOnDate(
      [booking()],
      [dorm, room({ id: "guest", kind: "private", number: "1" })],
      beds,
      TODAY,
      [
        {
          status: "active",
          hotelId: "h1",
          checkOut: "2027-01-01",
          rooms: [
            {
              roomId: "dorm",
              bedId: null,
              status: "active",
              checkIn: "2026-10-01",
              checkOut: "2026-11-01",
            },
          ],
        },
      ],
      TODAY
    );

    expect(result.occupied).toBe(7);
  });

  it("keeps a future room checkout that is shorter than the stay", () => {
    const result = occupancyOnDate(
      [],
      [dorm],
      beds,
      "2026-12-20",
      [
        {
          status: "active",
          hotelId: "h1",
          checkOut: "2027-01-01",
          rooms: [
            {
              roomId: "dorm",
              status: "active",
              checkIn: "2026-12-01",
              checkOut: "2026-12-15",
            },
          ],
        },
      ],
      TODAY
    );

    expect(result.occupied).toBe(0);
  });

  it("does not extend a room that was already checked out", () => {
    const result = occupancyOnDate(
      [],
      [room({ id: "p", kind: "private" })],
      [],
      TODAY,
      [
        {
          status: "active",
          hotelId: "h1",
          checkOut: "2027-01-01",
          rooms: [
            {
              roomId: "p",
              status: "checked_out",
              checkIn: "2026-10-01",
              checkOut: "2026-11-01",
              checkedOutAt: "2026-11-01",
            },
          ],
        },
      ],
      TODAY
    );

    expect(result.occupied).toBe(0);
  });
});

describe("nextOrganizationRoomCheckOut", () => {
  it("moves rooms that still end with the old stay", () => {
    expect(
      nextOrganizationRoomCheckOut("2026-11-01", "2027-01-01", {
        status: "active",
        checkOut: "2026-11-01",
      })
    ).toBe("2027-01-01");
  });

  it("leaves a room that was given its own dates", () => {
    expect(
      nextOrganizationRoomCheckOut("2026-11-01", "2027-01-01", {
        status: "active",
        checkOut: "2026-12-01",
      })
    ).toBeNull();
  });

  it("pulls a room back when the stay itself is shortened", () => {
    expect(
      nextOrganizationRoomCheckOut("2027-01-01", "2026-12-01", {
        status: "active",
        checkOut: "2027-01-01",
      })
    ).toBe("2026-12-01");
  });
});
