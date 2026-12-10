import { Camera, Link2, Music2, Play } from 'lucide-react';
import * as React from 'react';

const PLATFORMS = [
  { name: 'YouTube', note: 'Video & audio', Icon: Play, status: 'Ready' },
  { name: 'Instagram', note: 'Reels & audio', Icon: Camera, status: 'Ready' },
  { name: 'TikTok', note: 'Videos & audio', Icon: Music2, status: 'Ready' },
  { name: 'Direct link', note: 'MP4 · MP3 · M4A', Icon: Link2, status: 'Ready' },
];

export function SupportedPlatforms(): React.ReactElement {
  return (
    <section id="platforms" className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
      <div className="mb-6 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-400">
          Platforms
        </p>
        <h2 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Built for the links you actually share
        </h2>
      </div>

      <div className="mx-auto grid max-w-4xl grid-cols-2 gap-3 md:grid-cols-4">
        {PLATFORMS.map(({ name, note, Icon, status }) => (
          <div
            key={name}
            className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 transition-colors hover:border-white/[0.16] hover:bg-white/[0.04]"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-slate-200">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-white">{name}</span>
              <span
                className={
                  status === 'Soon'
                    ? 'block text-xs text-slate-500'
                    : 'block text-xs text-slate-400'
                }
              >
                {note}
              </span>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
