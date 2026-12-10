import * as React from 'react';

const NAV_LINKS = [
  { href: '/youtube-video-downloader/', label: 'YouTube' },
  { href: '/instagram-reel-downloader/', label: 'Instagram' },
  { href: '#faq', label: 'FAQ' },
];

export function Navbar(): React.ReactElement {
  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#070B14]/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
        <a
          href="/"
          className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 shadow-md shadow-indigo-500/20">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-5 w-5 text-white"
              aria-hidden="true"
            >
              <path
                d="M12 3v11m0 0l-4-4m4 4l4-4M5 17v1a2 2 0 002 2h10a2 2 0 002-2v-1"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <span className="text-lg font-bold tracking-tight text-white">
            Save<span className="text-indigo-400">Video</span>
          </span>
        </a>

        <nav
          aria-label="Primary"
          className="flex items-center gap-4 text-sm font-medium text-slate-300 sm:gap-7"
        >
          {NAV_LINKS.map((link) => (
            <a key={link.href} href={link.href} className="transition-colors hover:text-white">
              {link.label}
            </a>
          ))}
        </nav>
      </div>
    </header>
  );
}
