import * as React from 'react';

export function NotFoundPage(): React.ReactElement {
  return (
    <section className="mx-auto flex max-w-2xl flex-col items-center px-4 py-24 text-center sm:px-6">
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-indigo-400">Not found</p>
      <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-white">
        That page does not exist
      </h1>
      <p className="mt-4 text-base leading-relaxed text-slate-400">
        The link may be mistyped or the page may have moved. The downloader itself is still on the
        home page.
      </p>
      <a
        href="/"
        className="mt-8 inline-flex h-11 items-center justify-center rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-6 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition-all hover:brightness-110"
      >
        Back to SaveVideo
      </a>
    </section>
  );
}
