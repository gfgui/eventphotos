"use client";

import { DownloadIcon, PrinterIcon } from "lucide-react";
import { type CSSProperties, type ReactNode, useMemo, useState } from "react";
import { TextField } from "@/components/admin/form-parts";
import { EventMonogram } from "@/components/event-monogram";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { Dictionary } from "@/i18n/dictionaries/pt-BR";
import { format } from "@/i18n/format";
import { qrPath, qrSvgFile, wifiQrText } from "@/lib/qr";
import { cn } from "@/lib/utils";
import {
  type HeadingFontId,
  headingFontValue,
  type ThemeId,
} from "@/themes/config";

type Dict = Dictionary["admin"]["qrCode"];

type Props = {
  event: {
    slug: string;
    name: string;
    honorees: string[];
    /** Already formatted in the card's language. */
    date: string;
    /** The guests' address, the one the QR Code opens. */
    url: string;
  };
  theme: ThemeId;
  headingFont: HeadingFontId;
  /** Local mode runs on a Wi-Fi without internet, which phones warn about. */
  isLocalMode: boolean;
  /** PUBLIC_URL points at this machine, which no phone can open. */
  isLoopback: boolean;
  dict: Dict;
  /** The card's own texts, in the guests' language, which may differ from the panel's. */
  cardDict: Dict["card"];
};

/**
 * The QR Code of the event, on a card to print and spread over the tables. With the event's
 * Wi-Fi filled in, the card also gets a QR Code that joins the network. The password only
 * lives in this page: it is never sent to the server.
 */
export function QrCard({
  event,
  theme,
  headingFont,
  isLocalMode,
  isLoopback,
  dict,
  cardDict,
}: Props) {
  const [wifiName, setWifiName] = useState("");
  const [wifiPassword, setWifiPassword] = useState("");
  const network = wifiName.trim();
  const font = headingFontValue(headingFont);

  function downloadQrCode() {
    const file = new Blob([qrSvgFile(event.url)], { type: "image/svg+xml" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = `qr-code-${event.slug}.svg`;
    link.click();
    // Later, so the browser has started the download before the address goes away.
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
      <div className="grid max-w-md gap-6 print:hidden">
        <p className="text-sm text-muted-foreground">{dict.intro}</p>

        {isLoopback && (
          <Alert variant="destructive">
            <AlertDescription>
              {format(dict.loopbackWarning, { url: event.url })}
            </AlertDescription>
          </Alert>
        )}

        <fieldset className="grid gap-4">
          {/* A legend isn't a grid item, so its spacing comes from its own margin. */}
          <legend className="mb-1.5 text-sm font-medium">
            {dict.wifiTitle}
          </legend>
          <p className="text-xs text-muted-foreground">{dict.wifiHint}</p>
          <TextField
            id="wifi-name"
            label={dict.wifiName}
            value={wifiName}
            onChange={(change) => setWifiName(change.target.value)}
            autoComplete="off"
            maxLength={32}
          />
          <TextField
            id="wifi-password"
            label={dict.wifiPassword}
            hint={dict.wifiPasswordHint}
            value={wifiPassword}
            onChange={(change) => setWifiPassword(change.target.value)}
            autoComplete="off"
            maxLength={63}
            disabled={!network}
          />
        </fieldset>

        <div className="flex flex-wrap gap-3">
          <Button type="button" size="lg" onClick={() => window.print()}>
            <PrinterIcon data-icon="inline-start" />
            {dict.print}
          </Button>
          <Button
            type="button"
            size="lg"
            variant="outline"
            onClick={downloadQrCode}
          >
            <DownloadIcon data-icon="inline-start" />
            {dict.download}
          </Button>
        </div>
        <p className="-mt-3 text-xs text-muted-foreground">
          {dict.downloadHint}
        </p>
      </div>

      <section aria-label={dict.preview} className="justify-self-center">
        <article
          data-slot="print-card"
          data-theme={theme}
          style={
            font ? ({ "--heading-font": font } as CSSProperties) : undefined
          }
          className="flex w-[340px] flex-col items-center gap-6 border bg-background px-6 py-8 text-center font-sans text-foreground [print-color-adjust:exact] print:min-h-[148mm] print:w-[105mm] print:border-dashed"
        >
          <header className="grid justify-items-center gap-2">
            <EventMonogram event={event} className="text-4xl leading-none" />
            <h2
              data-slot="page-title"
              className="font-heading text-2xl leading-tight text-balance"
            >
              {event.name}
            </h2>
            <p className="text-sm text-muted-foreground">{event.date}</p>
          </header>

          {network ? (
            <div className="grid w-full grid-cols-2 gap-4">
              <Step title={cardDict.connectStep}>
                <QrCode
                  text={wifiQrText({ name: network, password: wifiPassword })}
                  label={format(cardDict.wifiQrLabel, { name: network })}
                  className="size-28"
                />
                <p className="text-xs break-words">
                  {format(cardDict.network, { name: network })}
                  <br />
                  {wifiPassword
                    ? format(cardDict.password, { password: wifiPassword })
                    : cardDict.openNetwork}
                </p>
              </Step>
              <Step title={cardDict.openStep}>
                <QrCode
                  text={event.url}
                  label={cardDict.eventQrLabel}
                  className="size-28"
                />
                <p className="text-xs break-all">{event.url}</p>
              </Step>
            </div>
          ) : (
            <Step title={cardDict.openOnly}>
              <QrCode
                text={event.url}
                label={cardDict.eventQrLabel}
                className="size-44"
              />
              <p className="text-xs break-all">{event.url}</p>
            </Step>
          )}

          {isLocalMode && (
            <p className="mt-auto text-xs text-balance text-muted-foreground">
              {cardDict.noInternet}
            </p>
          )}
        </article>
      </section>
    </div>
  );
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid content-start justify-items-center gap-2.5">
      <p className="text-sm font-medium text-balance">{title}</p>
      {children}
    </div>
  );
}

/** A QR Code in the theme's text color. The card's own background is its quiet zone. */
function QrCode({
  text,
  label,
  className,
}: {
  text: string;
  label: string;
  className?: string;
}) {
  const { path, size } = useMemo(() => qrPath(text), [text]);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className={cn("my-1 fill-current", className)}
    >
      <path d={path} />
    </svg>
  );
}
