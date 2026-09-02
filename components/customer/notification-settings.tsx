"use client";

import { useState, useEffect, useTransition } from "react";
import {
  getNotificationPreferences,
  updateNotificationPreferences,
} from "@/lib/actions/notifications";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { Bell, Loader2 } from "lucide-react";

interface Preferences {
  email: boolean;
  sms: boolean;
  push: boolean;
  marketing: boolean;
  offers: boolean;
  plantCare: boolean;
}

const defaultPrefs: Preferences = {
  email: true,
  sms: false,
  push: true,
  marketing: false,
  offers: true,
  plantCare: true,
};

const SETTINGS = [
  {
    section: "Channels",
    items: [
      { key: "email" as const, label: "Email Notifications", desc: "Receive updates via email" },
      { key: "sms" as const, label: "SMS Notifications", desc: "Receive updates via text message" },
      { key: "push" as const, label: "Push Notifications", desc: "Browser push notifications" },
    ],
  },
  {
    section: "Topics",
    items: [
      { key: "marketing" as const, label: "Marketing", desc: "New arrivals and seasonal campaigns" },
      { key: "offers" as const, label: "Offers & Discounts", desc: "Exclusive deals and coupon codes" },
      { key: "plantCare" as const, label: "Plant Care Tips", desc: "Watering reminders and care guides" },
    ],
  },
];

export function NotificationSettings() {
  const [prefs, setPrefs] = useState<Preferences>(defaultPrefs);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    getNotificationPreferences()
      .then((data) => {
        if (data) {
          setPrefs({
            email: data.email,
            sms: data.sms,
            push: data.push,
            marketing: data.marketing,
            offers: data.offers,
            plantCare: data.plantCare,
          });
        }
      })
      .finally(() => setLoading(false));
  }, []);

  function handleToggle(key: keyof Preferences, checked: boolean) {
    const updated = { ...prefs, [key]: checked };
    setPrefs(updated);

    startTransition(async () => {
      try {
        await updateNotificationPreferences({ [key]: checked });
        toast.success("Preference saved");
      } catch {
        setPrefs(prefs);
        toast.error("Failed to save preference");
      }
    });
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <Card>
      <CardContent>
        <div className="flex items-center gap-2">
          <Bell className="size-5 text-muted-foreground" />
          <h2 className="font-display text-lg font-semibold">
            Notification Preferences
          </h2>
        </div>

        {SETTINGS.map((section, si) => (
          <div key={section.section}>
            {si > 0 && <Separator className="my-4" />}
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {section.section}
            </p>
            <div className="mt-3 space-y-4">
              {section.items.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-4"
                >
                  <div>
                    <Label className="text-sm font-medium">{item.label}</Label>
                    <p className="text-xs text-muted-foreground">{item.desc}</p>
                  </div>
                  <Switch
                    checked={prefs[item.key]}
                    onCheckedChange={(checked: boolean) =>
                      handleToggle(item.key, checked)
                    }
                    disabled={isPending}
                  />
                </div>
              ))}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
