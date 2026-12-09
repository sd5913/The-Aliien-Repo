import { registerPlugin } from "@capacitor/core";

export const nativeApp = registerPlugin<{
  openSettings(): Promise<void>;
  updateNotifications(options: { enabled: boolean }): Promise<{ authorized?: boolean }>;
  getVersion(): Promise<{ version: string; build: string }>;
  finishLaunch(): Promise<void>;
  completeOnboarding(): Promise<void>;
  pickDeadline(options: {
    value?: number;
    locale: string;
    title: string;
    dateLabel: string;
    timeLabel: string;
    doneLabel: string;
    cancelLabel: string;
  }): Promise<{ value?: number }>;
}>("AppUtilities");

declare global {
  interface Window {
    bothPlsNeedsOnboarding?: boolean;
  }
}
