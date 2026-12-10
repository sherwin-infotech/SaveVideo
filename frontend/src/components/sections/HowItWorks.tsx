import { ClipboardPaste, Download, SlidersHorizontal } from 'lucide-react';
import * as React from 'react';
import { Card } from '@/components/ui/Card';

const STEPS = [
  {
    step: '01',
    title: 'Paste a Link',
    description:
      'Drop in a YouTube, Instagram or direct media link. SaveVideo checks the URL and detects the platform instantly.',
    icon: ClipboardPaste,
  },
  {
    step: '02',
    title: 'Pick a Quality',
    description:
      'Preview the media, then choose a video resolution or extract the audio track. File sizes are shown before you download.',
    icon: SlidersHorizontal,
  },
  {
    step: '03',
    title: 'Save the File',
    description:
      'Your file downloads through a short-lived link and the temporary copy is deleted automatically afterwards.',
    icon: Download,
  },
];

export function HowItWorks(): React.ReactElement {
  return (
    <section id="how-it-works" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <div className="mx-auto mb-12 max-w-2xl text-center">
        <span className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
          Workflow
        </span>
        <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
          How SaveVideo Works
        </h2>
        <p className="mt-3 text-base text-slate-400">
          Paste a link, choose a quality, keep the file.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {STEPS.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.step} className="relative overflow-hidden p-6 hover:border-indigo-400/30">
              <div className="mb-5 flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300 border border-indigo-400/20">
                  <Icon className="h-5 w-5" />
                </div>
                <span className="font-mono text-sm font-bold text-slate-500">{item.step}</span>
              </div>
              <h3 className="text-lg font-semibold text-white">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{item.description}</p>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
