"use client";
import { useEffect, useState } from "react";
import { Bell, BellRing } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

function urlB64ToUint8Array(b64) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

// Subscribes this device to gate alerts (Web Push). On iPhone this works once the PWA is added to the home screen.
export function PushToggle() {
  const [state, setState] = useState("idle");
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return setState("unsupported");
    navigator.serviceWorker.register("/sw.js").then(async (reg) => {
      if (await reg.pushManager.getSubscription()) setState("on");
    }).catch(() => setState("unsupported"));
  }, []);

  const enable = async () => {
    try {
      const { public_key } = await fetch("/api/push/key").then((r) => r.json());
      if (!public_key) throw new Error("Push is not configured on the server (VAPID keys)");
      if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications were blocked");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(public_key) });
      const r = await fetch("/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sub) });
      if (!r.ok) throw new Error("Server rejected the subscription");
      setState("on");
      toast.success("Gate alerts enabled on this device");
    } catch (e) {
      toast.error(e.message);
    }
  };

  if (state === "unsupported") return null;
  return state === "on" ? (
    <Button variant="outline" size="sm" disabled><BellRing /> Alerts on</Button>
  ) : (
    <Button variant="outline" size="sm" onClick={enable}><Bell /> Enable alerts</Button>
  );
}
