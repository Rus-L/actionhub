import { claimPopup, dismissPopup, releasePopup } from "./popup";

test("a new popup closes the one that was open", async () => {
  let open = "task";
  await claimPopup("task", async () => {
    open = "";
    releasePopup("task");
    return true;
  });
  const opened = await claimPopup("event", async () => true);
  expect(opened).toBe(true);
  expect(open).toBe("");
  releasePopup("event");
});

test("a popup stays open when its save fails", async () => {
  await claimPopup("task", async () => false);
  const opened = await claimPopup("settings", async () => true);
  expect(opened).toBe(false);
  releasePopup("task");
});

test("a click away closes the open popup", async () => {
  let open = "task";
  await claimPopup("task", async () => {
    open = "";
    releasePopup("task");
    return true;
  });
  expect(await dismissPopup()).toBe(true);
  expect(open).toBe("");
  const opened = await claimPopup("event", async () => true);
  expect(opened).toBe(true);
  releasePopup("event");
});

test("a click away leaves the popup when its save fails", async () => {
  await claimPopup("task", async () => false);
  expect(await dismissPopup()).toBe(false);
  const opened = await claimPopup("settings", async () => true);
  expect(opened).toBe(false);
  releasePopup("task");
});
