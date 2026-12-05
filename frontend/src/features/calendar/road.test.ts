import { roadLayout } from "./road";

test("road card ends at the main buffer", () => {
  const laid = roadLayout("2026-11-16T12:00:00.000Z", 10, 40);
  expect(laid).toEqual({
    bufferEnd: "2026-11-16T11:50:00.000Z",
    roadEnd: "2026-11-16T11:50:00.000Z",
    roadStart: "2026-11-16T11:10:00.000Z",
  });
});

test("a road without a measured duration is not placed", () => {
  expect(roadLayout("2026-11-16T12:00:00.000Z", 10, null)).toBeNull();
});
