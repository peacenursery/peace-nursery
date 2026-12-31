"use client";

import { useState, useEffect, useTransition } from "react";
import { getNotificationPreferences, updateNotificationPreferences } from "@/lib/actions/notifications";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";
import { SectionLoader } from "@/components/ui/loaders";
import { errorText } from "@/lib/user-error";

/** Only what we really send and check (lib/plant-care.ts, lib/actions/wishlist-alerts.ts). */
const SETTINGS = [
  { key: "plantCare", label: "Watering reminders", desc: "When a plant in your collection is due" },
  { key: "offers", label: "Wishlist alerts", desc: "When something you saved costs less or is back in stock" },
] as const;

export function NotificationSettings() {
  const [prefs, setPrefs] = useState({ plantCare: true, offers: true });
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    getNotificationPreferences()
      .then((data) => data && setPrefs({ plantCare: data.plantCare, offers: data.offers }))
      .finally(() => setLoading(false));
  }, []);

  function handleToggle(key: keyof typeof prefs, checked: boolean) {
    setPrefs({ ...prefs, [key]: checked });
    startTransition(async () => {
      try {
        await updateNotificationPreferences({ [key]: checked });
        toast.success("Saved");
      } catch (error) {
        setPrefs(prefs);
        toast.error(errorText(error, "Couldn't save that. Try again."));
      }
    });
  }

  if (loading) return <SectionLoader label="Loading preferences" minHeight="8rem" />;

  return (
    <Card>
      <CardContent className="space-y-5">
        {SETTINGS.map((item) => (
          <div key={item.key} className="flex items-center justify-between gap-4">
            <div>
              <Label htmlFor={`notify-${item.key}`} className="text-sm font-medium">
                {item.label}
              </Label>
              <p className="text-xs text-muted-foreground">{item.desc}</p>
            </div>
            <Switch
              id={`notify-${item.key}`}
              checked={prefs[item.key]}
              onCheckedChange={(checked: boolean) => handleToggle(item.key, checked)}
              disabled={isPending}
            />
          </div>
        ))}
        <p className="border-t pt-4 text-xs text-muted-foreground">Updates about your orders are always sent, so these switches don&apos;t change them.</p>
      </CardContent>
    </Card>
  );
}
