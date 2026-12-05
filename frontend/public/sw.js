self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(data.title || "Action Hub", {
      body: data.body || "Напоминание",
      data,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const url = new URL("/", self.location.origin);
  url.searchParams.set("open", data.object_type || "");
  url.searchParams.set("id", data.object_id || "");
  url.searchParams.set("at", data.object_starts_at || "");
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      const open = windows.find((item) => item.url.startsWith(self.location.origin));
      if (open && "navigate" in open) {
        await open.navigate(url.href);
        return open.focus();
      }
      return self.clients.openWindow(url.href);
    }),
  );
});
