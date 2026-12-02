import { registerPlugin } from "@capacitor/core";

export const nativeApp = registerPlugin<{
  openSettings(): Promise<void>;
  getVersion(): Promise<{ version: string; build: string }>;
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
