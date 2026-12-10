import * as React from 'react';
import { Modal } from '@/components/ui/Modal';
import { TOOL_ROUTES, routeHref } from '@/lib/site';

type LegalDoc = 'privacy' | 'terms' | 'contact' | null;

export function Footer(): React.ReactElement {
  const [activeDoc, setActiveDoc] = React.useState<LegalDoc>(null);

  return (
    <footer className="border-t border-white/[0.08] bg-[#050811] py-12">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col gap-10 sm:flex-row sm:justify-between">
          <div className="max-w-xs">
            <a href="/" className="text-base font-bold text-white">
              Save<span className="text-indigo-400">Video</span>
            </a>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Save video and audio from YouTube, Instagram &amp; TikTok — a HolySpace project.
            </p>
          </div>

          <nav aria-label="Tools">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Tools</p>
            <ul className="mt-3 space-y-2 text-sm text-slate-400">
              {TOOL_ROUTES.map((route) => (
                <li key={route.path}>
                  <a href={routeHref(route.path)} className="transition-colors hover:text-white">
                    {route.h1} {route.h1Accent}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="sm:text-right">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
              Legal
            </p>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-400 sm:justify-end">
              <button
                type="button"
                onClick={() => setActiveDoc('privacy')}
                className="transition-colors hover:text-white cursor-pointer"
              >
                Privacy
              </button>
              <button
                type="button"
                onClick={() => setActiveDoc('terms')}
                className="transition-colors hover:text-white cursor-pointer"
              >
                Terms
              </button>
              <button
                type="button"
                onClick={() => setActiveDoc('contact')}
                className="transition-colors hover:text-white cursor-pointer"
              >
                Contact
              </button>
            </div>
          </div>
        </div>
      </div>

      <Modal
        open={activeDoc === 'privacy'}
        title="Privacy Policy"
        onClose={() => setActiveDoc(null)}
      >
        <p>
          SaveVideo processes submitted media URLs strictly in memory to inspect metadata and
          prepare temporary download streams.
        </p>
        <p>
          Submitted URLs are never stored in persistent databases, and temporary download files
          automatically expire and are deleted after delivery or within minutes.
        </p>
      </Modal>

      <Modal
        open={activeDoc === 'terms'}
        title="Terms of Service"
        onClose={() => setActiveDoc(null)}
      >
        <p>
          SaveVideo is designed exclusively for downloading media that you own, have created, or
          have explicit authorization from the rights holder to download.
        </p>
        <p>
          Circumventing DRM, bypassing authentication, or accessing private or restricted content
          is strictly prohibited.
        </p>
      </Modal>

      <Modal
        open={activeDoc === 'contact'}
        title="Contact SaveVideo"
        onClose={() => setActiveDoc(null)}
      >
        <p>
          For security disclosures, provider integration inquiries, or support, reach out to our
          engineering team at <span className="font-mono text-indigo-300">support@holyspace.live</span>.
        </p>
      </Modal>
    </footer>
  );
}
