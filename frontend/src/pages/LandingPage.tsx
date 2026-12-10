import * as React from 'react';
import { DownloaderWorkspace } from '@/components/downloader/DownloaderWorkspace';
import { FaqSection } from '@/components/sections/FaqSection';
import { HowItWorks } from '@/components/sections/HowItWorks';
import type { RouteContent } from '@/lib/site';
import { routeHref } from '@/lib/site';

export function LandingPage({ route }: { route: RouteContent }): React.ReactElement {
  return (
    <>
      <section className="hero-glow relative overflow-hidden px-4 pb-10 pt-12 sm:px-6 sm:pt-16">
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-slate-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            {route.badge}
          </span>

          <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-white text-balance sm:text-5xl">
            {route.h1}{' '}
            <span className="bg-gradient-to-r from-indigo-400 via-cyan-300 to-indigo-400 bg-clip-text text-transparent">
              {route.h1Accent}
            </span>
          </h1>

          <p className="mx-auto mt-4 max-w-xl text-balance text-base leading-relaxed text-slate-400">
            {route.intro}
          </p>
        </div>

        <div className="mt-8">
          <DownloaderWorkspace />
        </div>

        <p className="mx-auto mt-4 max-w-md text-center text-xs leading-relaxed text-slate-500">
          Only download content you own or are authorized to save.
        </p>
      </section>

      <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        {route.sections.map((section) => (
          <section key={section.heading} className="mb-10 last:mb-0">
            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {section.heading}
            </h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph} className="mt-3 text-base leading-relaxed text-slate-300">
                {paragraph}
              </p>
            ))}
          </section>
        ))}
      </article>

      <HowItWorks />
      <FaqSection items={route.faqs} />

      <section className="mx-auto max-w-5xl px-4 pb-16 pt-4 sm:px-6">
        <h2 className="mb-6 text-sm font-semibold uppercase tracking-[0.18em] text-indigo-400">
          More from SaveVideo
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {route.related.map((link) => (
            <a
              key={link.path}
              href={routeHref(link.path)}
              className="group rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 transition-colors hover:border-white/[0.16] hover:bg-white/[0.04]"
            >
              <span className="block text-sm font-semibold text-white group-hover:text-indigo-200">
                {link.label}
              </span>
              <span className="mt-1 block text-xs leading-relaxed text-slate-400">
                {link.description}
              </span>
            </a>
          ))}
        </div>
      </section>
    </>
  );
}
