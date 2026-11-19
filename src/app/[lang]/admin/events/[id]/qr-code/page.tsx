import { Suspense } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import { AdminSkeleton } from "@/components/admin/admin-skeleton";
import { EventHeader } from "@/components/admin/event-header";
import { QrCard } from "@/components/admin/qr-card";
import { dictionaryOf, getDictionary, getLocale } from "@/i18n/dictionaries";
import { formatEventDate } from "@/i18n/format";
import { env } from "@/lib/env";
import { fixedLocale, guestUrl } from "@/lib/events";
import { getHostEvent } from "@/lib/host-events";
import { requireHost } from "@/lib/host-session";
import { isLoopbackUrl } from "@/lib/qr";
import { parseAppearance } from "@/themes/config";

type Props = PageProps<"/[lang]/admin/events/[id]/qr-code">;

export default function EventQrCodePage({ params }: Props) {
  return (
    <Suspense fallback={<AdminSkeleton />}>
      <EventQrCode params={params} />
    </Suspense>
  );
}

async function EventQrCode({ params }: Pick<Props, "params">) {
  const { id } = await params;
  const [lang, dict] = await Promise.all([getLocale(), getDictionary()]);
  const host = await requireHost(lang);
  const event = await getHostEvent(host.id, id);
  // The card is for the guests: in their language when the hosts fixed one.
  const cardLocale = fixedLocale(event) ?? lang;
  const { theme, headingFont } = parseAppearance(event.appearance);

  return (
    <AdminShell lang={lang} hostName={host.name} dict={dict}>
      <EventHeader
        lang={lang}
        event={event}
        current="qrCode"
        dict={dict.admin.event}
      />
      <div className="mt-6 print:mt-0">
        <QrCard
          event={{
            slug: event.slug,
            name: event.name,
            honorees: event.honorees,
            date: formatEventDate(event.date, cardLocale),
            url: guestUrl(event),
          }}
          theme={theme}
          headingFont={headingFont}
          isLocalMode={env.DEPLOY_MODE === "local"}
          isLoopback={isLoopbackUrl(env.PUBLIC_URL)}
          dict={dict.admin.qrCode}
          cardDict={dictionaryOf(cardLocale).admin.qrCode.card}
        />
      </div>
    </AdminShell>
  );
}
