import { ChevronDown, ExternalLink, RadioTower } from 'lucide-react';

export default function BusTrackingLinks() {
  return (
    <section aria-label="Pelacakan bus resmi MJT" className="rounded-2xl border border-line bg-white p-2.5">
      <div className="grid grid-cols-2 items-start gap-2">
        <a
          href="https://mjt.trans.my.id/pis/web"
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-mint px-2 py-2 text-center text-sm font-bold text-leaf hover:bg-mint/70"
        >
          <RadioTower className="size-4 shrink-0" aria-hidden="true" />
          Lacak Bus
          <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
        </a>
        <details className="group min-w-0 rounded-xl bg-lilac">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-center text-sm font-bold text-plum hover:bg-blush [&::-webkit-details-marker]:hidden">
            Aplikasi MJT
            <ChevronDown className="size-4 shrink-0 group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="space-y-1 border-t border-line p-1.5">
            <a
              href="https://play.google.com/store/apps/details?id=ngi.muchi.mjt"
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 items-center justify-between gap-1 rounded-lg bg-white px-2 py-1.5 text-sm font-semibold text-plum"
            >
              Google Play
              <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
            </a>
            <a
              href="https://apps.apple.com/id/app/metro-jabar-trans/id6749563731"
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 items-center justify-between gap-1 rounded-lg bg-white px-2 py-1.5 text-sm font-semibold text-plum"
            >
              App Store
              <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </details>
      </div>
    </section>
  );
}
