// Service worker: only used to show alerts as phone notifications.
// Phones (Android Chrome) can't show `new Notification()` from a page, only
// from a service worker. Tapping the notification brings the app back.

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => "focus" in client);
      return open ? open.focus() : self.clients.openWindow(event.notification.data?.url ?? "/");
    }),
  );
});
