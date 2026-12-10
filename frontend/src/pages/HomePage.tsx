import * as React from 'react';
import { DownloaderWorkspace } from '@/components/downloader/DownloaderWorkspace';
import { FaqSection } from '@/components/sections/FaqSection';
import { HowItWorks } from '@/components/sections/HowItWorks';
import { SupportedPlatforms } from '@/components/sections/SupportedPlatforms';

export function HomePage(): React.ReactElement {
  return (
    <>
      <section className="hero-glow relative overflow-hidden px-4 pb-10 pt-12 sm:px-6 sm:pt-16">
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-slate-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            Free · No signup · No watermark
          </span>

          <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-white text-balance sm:text-5xl">
            Save Video.{' '}
            <span className="bg-gradient-to-r from-indigo-400 via-cyan-300 to-indigo-400 bg-clip-text text-transparent">
              Simply.
            </span>
          </h1>

          <p className="mx-auto mt-4 max-w-xl text-balance text-base leading-relaxed text-slate-400">
            Download MP4 video or M4A audio from YouTube, Instagram and TikTok — or any direct media
            link.
          </p>
        </div>

        <div className="mt-8">
          <DownloaderWorkspace />
        </div>

        <p className="mx-auto mt-4 max-w-md text-center text-xs leading-relaxed text-slate-500">
          Only download content you own or are authorized to save.
        </p>
      </section>

      <SupportedPlatforms />
      <HowItWorks />
      <FaqSection />
    </>
  );
}
