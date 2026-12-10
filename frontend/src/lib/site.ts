export const SITE_URL = 'https://savevideo.holyspace.live';
export const SITE_NAME = 'SaveVideo';

export interface FaqEntry {
  id: string;
  question: string;
  answer: string;
}

export interface ContentSection {
  heading: string;
  paragraphs: string[];
}

export interface RelatedLink {
  path: string;
  label: string;
  description: string;
}

export interface RouteContent {
  path: string;
  title: string;
  description: string;
  badge: string;
  h1: string;
  h1Accent: string;
  intro: string;
  sections: ContentSection[];
  faqs: FaqEntry[];
  related: RelatedLink[];
}

export const HOME_FAQS: FaqEntry[] = [
  {
    id: 'authorized-use',
    question: 'What content am I allowed to download with SaveVideo?',
    answer:
      'SaveVideo is built strictly for media you own, created, or have explicit permission from the copyright holder to download. It does not bypass DRM, login walls, or platform access controls.',
  },
  {
    id: 'supported-platforms',
    question: 'Which platforms can SaveVideo download from?',
    answer:
      'YouTube videos, Shorts and audio, Instagram reels, video posts and audio tracks, TikTok videos and audio, and direct media links (MP4, WebM, MP3, M4A). Every download goes through format inspection first, so you can choose the resolution or extract audio.',
  },
  {
    id: 'privacy',
    question: 'Does SaveVideo store the URLs I paste or the files I download?',
    answer:
      'No. URLs are inspected in memory only, and temporary download files are stored with a short TTL and automatically deleted after delivery or expiration.',
  },
  {
    id: 'security',
    question: 'How does SaveVideo protect against malicious URLs?',
    answer:
      'The backend enforces HTTP/HTTPS-only schemes, blocks localhost and private IPv4/IPv6 ranges via DNS checks, validates redirect hops, and checks response MIME types and file sizes.',
  },
];

export const HOME_ROUTE: RouteContent = {
  path: '/',
  title: 'SaveVideo — Free Video & Audio Downloader for YouTube, Instagram & TikTok',
  description:
    'Save video and audio from YouTube, Instagram and TikTok as MP4 or M4A. Paste a link, choose a quality, and download free — no signup, no watermark, authorized content only.',
  badge: 'Free · No signup · No watermark',
  h1: 'Save Video.',
  h1Accent: 'Simply.',
  intro:
    'Download MP4 video or M4A audio from YouTube, Instagram and TikTok — or any direct media link.',
  sections: [],
  faqs: HOME_FAQS,
  related: [],
};

const LANDING_ROUTES: RouteContent[] = [
  {
    path: '/instagram-reel-downloader',
    title: 'Instagram Reel Downloader — Save Reels in HD, Free | SaveVideo',
    description:
      'Save Instagram reels to your phone as HD MP4. Paste a public reel link, pick a quality and download — free, no signup, no watermark.',
    badge: 'Instagram · Reels',
    h1: 'Instagram Reel',
    h1Accent: 'Downloader',
    intro:
      'Paste a public Instagram reel link and save it as an MP4 in the highest quality the uploader provided. No signup, no watermark, no app to install.',
    sections: [
      {
        heading: 'How to save an Instagram reel',
        paragraphs: [
          'Open the reel in the Instagram app, tap the share icon and choose Copy link. On a desktop browser, copy the address from the address bar instead — both forms work.',
          'Paste the link into the box above and press Download. SaveVideo reads the post, checks that it is public, and lists every video quality Instagram exposed for it.',
          'Pick a resolution and the MP4 saves to your device. The temporary copy on our server is deleted automatically once the transfer finishes or the link expires.',
        ],
      },
      {
        heading: 'What you can and cannot download',
        paragraphs: [
          'Public reels and video posts are supported, including reels with music beds or voice-over. Vertical video keeps its original portrait shape, so it looks right on a phone without letterboxing or cropping.',
          'Photo-only posts and photo carousels are not supported because there is no video track to save. Private accounts cannot be fetched without a login, so SaveVideo does not attempt them.',
        ],
      },
      {
        heading: 'Quality and privacy',
        paragraphs: [
          'SaveVideo does not re-encode the video unless it has to merge separate video and audio streams, so the file you get matches what Instagram served. If you only need the soundtrack, use the Instagram audio downloader instead.',
          'Submitted links are processed in memory and never written to a database. Downloads are delivered through a short-lived, single-use link.',
        ],
      },
    ],
    faqs: [
      {
        id: 'free',
        question: 'Is it free to download Instagram reels?',
        answer:
          'Yes. SaveVideo is free, needs no account, and adds no watermark to the file. There is no per-download charge or queue.',
      },
      {
        id: 'size',
        question: 'Why does my reel show an unknown file size?',
        answer:
          'Instagram does not always publish a byte size for a reel. SaveVideo still enforces a 100 MB per-file ceiling after the download starts, so an oversized file is rejected rather than stored.',
      },
      {
        id: 'private',
        question: 'Can I download a reel from a private account?',
        answer:
          'No. SaveVideo only works with public posts. It does not log in, and it does not bypass account privacy settings.',
      },
      {
        id: 'audio',
        question: 'Does the download include the audio?',
        answer:
          'Yes. Reels are saved with their original audio track. You can also save the audio separately as an M4A file.',
      },
    ],
    related: [
      {
        path: '/instagram-audio-downloader',
        label: 'Instagram audio downloader',
        description: 'Save just the soundtrack from a reel as an M4A file.',
      },
      {
        path: '/youtube-shorts-downloader',
        label: 'YouTube Shorts downloader',
        description: 'Save vertical Shorts in their original resolution.',
      },
      {
        path: '/save-video-from-link',
        label: 'Save video from a link',
        description: 'Works with any public video or direct media URL.',
      },
    ],
  },
  {
    path: '/instagram-audio-downloader',
    title: 'Instagram Audio Downloader — Save Reel Audio as M4A | SaveVideo',
    description:
      'Extract audio from Instagram reels and video posts and save it as M4A. Free, no signup, original quality, works with public posts.',
    badge: 'Instagram · Audio',
    h1: 'Instagram Audio',
    h1Accent: 'Downloader',
    intro:
      'Save the audio from a public Instagram reel or video post as an M4A file you can keep, reuse, or listen to offline.',
    sections: [
      {
        heading: 'How to save Instagram audio',
        paragraphs: [
          'Copy the link to the reel whose audio you want. In the Instagram app that is Share, then Copy link; on desktop it is the address bar.',
          'Paste the link above and press Download, then choose the audio option from the format list. SaveVideo extracts the original audio track rather than recording your speakers, so there is no background noise.',
        ],
      },
      {
        heading: 'What format you get',
        paragraphs: [
          'Files are saved as M4A with AAC audio — the same format Instagram uses. That plays on iPhone, Android, Windows and macOS without extra codecs, and keeps the original bitrate.',
          'If an older player insists on MP3, convert the M4A once with any converter. Re-encoding twice would only reduce quality, which is why SaveVideo does not do it for you.',
        ],
      },
      {
        heading: 'Good to know',
        paragraphs: [
          'Audio is only available when the post has a video track. A photo carousel has nothing to extract.',
          'Reels that use licensed music can be muted or blocked in some regions. That restriction comes from Instagram, and SaveVideo cannot work around it.',
        ],
      },
    ],
    faqs: [
      {
        id: 'format',
        question: 'What format is the audio saved in?',
        answer:
          'M4A with AAC audio, the original track from the post. It plays on phones and desktops without conversion.',
      },
      {
        id: 'mp3',
        question: 'Can I get MP3 instead?',
        answer:
          'Not directly. Converting M4A to MP3 means re-encoding, which lowers quality. Any standard converter can do it locally if you need the older format.',
      },
      {
        id: 'photo',
        question: 'Can I download audio from a photo post?',
        answer:
          'No. Photo posts and photo carousels have no audio track, so there is nothing to extract.',
      },
      {
        id: 'stories',
        question: 'Does it work with Instagram Stories?',
        answer:
          'No. Stories are not public, shareable links, so SaveVideo cannot fetch them. Reels and public video posts are supported.',
      },
    ],
    related: [
      {
        path: '/instagram-reel-downloader',
        label: 'Instagram reel downloader',
        description: 'Save the full reel as an MP4 video.',
      },
      {
        path: '/youtube-video-downloader',
        label: 'YouTube video downloader',
        description: 'Save YouTube video or audio in the best available quality.',
      },
      {
        path: '/save-video-from-link',
        label: 'Save video from a link',
        description: 'Paste any public media URL and choose a format.',
      },
    ],
  },
  {
    path: '/youtube-video-downloader',
    title: 'YouTube Video Downloader — Save MP4 in HD, Free | SaveVideo',
    description:
      'Download YouTube videos as MP4 in the best resolution the uploader offers, or save the audio track. Free, no signup, merges video and audio automatically.',
    badge: 'YouTube · Video',
    h1: 'YouTube Video',
    h1Accent: 'Downloader',
    intro:
      'Download YouTube videos as MP4 in the best quality the uploader offers, or save just the audio track.',
    sections: [
      {
        heading: 'How to download a YouTube video',
        paragraphs: [
          'Copy the video address from your browser or the share sheet, paste it above, and press Download.',
          'SaveVideo lists the resolutions YouTube exposed for that video — from 360p up to 4K where available — and merges the video and audio streams automatically before offering the file.',
          'Choose a quality and the MP4 is prepared for download. If you only need the sound, choose the audio-only option instead.',
        ],
      },
      {
        heading: 'Quality, formats and merging',
        paragraphs: [
          'YouTube stores higher resolutions as separate video and audio streams. SaveVideo merges them with ffmpeg, so a 1080p download arrives as one playable MP4 rather than a silent video file.',
          'Very long or very high resolution videos can exceed the 100 MB per-file limit. In that case pick a lower resolution or download the audio track alone.',
        ],
      },
      {
        heading: 'When YouTube refuses',
        paragraphs: [
          'YouTube sometimes asks a server to confirm it is not a bot. SaveVideo retries with alternative player clients automatically, but a datacenter IP can still be refused for some videos.',
          'Age-restricted and private videos require cookies and are not downloadable by default. Only download videos you own or have permission to save.',
        ],
      },
    ],
    faqs: [
      {
        id: 'resolutions',
        question: 'What resolutions can I download?',
        answer:
          'Whatever the uploader provided — commonly 360p, 720p and 1080p, and up to 4K when the source has it. SaveVideo lists the real options it finds, not a fixed menu.',
      },
      {
        id: 'bot',
        question: 'Why did my download fail with a bot check?',
        answer:
          'YouTube blocks some server IP ranges. SaveVideo retries with alternative clients, but if YouTube still refuses, that video cannot be fetched from this server without cookies.',
      },
      {
        id: 'shorts',
        question: 'Can I download YouTube Shorts?',
        answer:
          'Yes. Shorts links work exactly like normal video links. There is a dedicated YouTube Shorts downloader page for the vertical-video details.',
      },
      {
        id: 'legal',
        question: 'Is downloading YouTube videos allowed?',
        answer:
          'Only for content you own, content licensed for reuse, or where the platform permits it. SaveVideo is a tool and does not grant you any rights to the media.',
      },
    ],
    related: [
      {
        path: '/youtube-shorts-downloader',
        label: 'YouTube Shorts downloader',
        description: 'Save vertical Shorts in their original resolution.',
      },
      {
        path: '/instagram-reel-downloader',
        label: 'Instagram reel downloader',
        description: 'Save public Instagram reels as HD MP4.',
      },
      {
        path: '/save-video-from-link',
        label: 'Save video from a link',
        description: 'Works with any public video or direct media URL.',
      },
    ],
  },
  {
    path: '/youtube-shorts-downloader',
    title: 'YouTube Shorts Downloader — Save Shorts as MP4, Free | SaveVideo',
    description:
      'Save YouTube Shorts as vertical MP4 files in the highest resolution available. Paste a Shorts link, pick a quality, download free — no signup.',
    badge: 'YouTube · Shorts',
    h1: 'YouTube Shorts',
    h1Accent: 'Downloader',
    intro:
      'Save YouTube Shorts as vertical MP4 files in the highest resolution the uploader provided.',
    sections: [
      {
        heading: 'How to save a YouTube Short',
        paragraphs: [
          'Open the Short, tap Share and choose Copy link. Shorts links look like youtube.com/shorts/… and work exactly like ordinary video links.',
          'Paste the link above and press Download, then choose a resolution. SaveVideo merges the audio and video streams into one MP4 automatically.',
        ],
      },
      {
        heading: 'Why Shorts report quality differently',
        paragraphs: [
          'Shorts are portrait video, usually 1080×1920. SaveVideo labels quality using the shorter side, so a "1080p" Short means full-height portrait video rather than a wide 1080p frame.',
          'The file keeps the original aspect ratio and audio. Nothing is cropped to fit a landscape player.',
        ],
      },
      {
        heading: 'Good to know',
        paragraphs: [
          'Public Shorts usually download without cookies. Region-locked or age-restricted Shorts can still be refused by YouTube, and SaveVideo will say so instead of returning a broken file.',
        ],
      },
    ],
    faqs: [
      {
        id: 'watermark',
        question: 'Do Shorts download with a watermark?',
        answer:
          'No. YouTube does not add a download watermark, and SaveVideo does not add one either.',
      },
      {
        id: 'audio',
        question: 'Can I save only the audio from a Short?',
        answer:
          'Yes. Choose the audio-only option and SaveVideo extracts the original track as M4A.',
      },
      {
        id: 'label',
        question: 'Why is the resolution label different from a normal video?',
        answer:
          'Shorts are vertical. The label uses the shorter side of the frame, so 1080p means 1080 pixels wide by 1920 tall.',
      },
      {
        id: 'fail',
        question: 'Why would a Short fail to download?',
        answer:
          'Region locks, age restrictions or a YouTube bot check can block a specific Short from a server IP. Retrying later sometimes works.',
      },
    ],
    related: [
      {
        path: '/youtube-video-downloader',
        label: 'YouTube video downloader',
        description: 'Save full-length YouTube videos as MP4.',
      },
      {
        path: '/instagram-reel-downloader',
        label: 'Instagram reel downloader',
        description: 'Save public Instagram reels as HD MP4.',
      },
      {
        path: '/save-video-from-link',
        label: 'Save video from a link',
        description: 'Works with any public video or direct media URL.',
      },
    ],
  },
  {
    path: '/save-video-from-link',
    title: 'Save Video From a Link — Free Online Video Downloader | SaveVideo',
    description:
      'Paste any public video link and save it as MP4 or M4A. Works with YouTube, Instagram and direct media URLs — free, no signup.',
    badge: 'Any link · MP4 or M4A',
    h1: 'Save Video',
    h1Accent: 'From a Link',
    intro:
      'Paste any public video link and keep the file. SaveVideo works with YouTube, Instagram, and direct media URLs that point at a single video or audio file.',
    sections: [
      {
        heading: 'How it works',
        paragraphs: [
          'Paste the link and press Download. SaveVideo inspects the address before fetching anything: it requires HTTP or HTTPS, rejects localhost and private network ranges, and checks the response type before saving.',
          'Once the media is inspected, you see the real formats and sizes, then choose one. Nothing downloads until you pick a format.',
        ],
      },
      {
        heading: 'What counts as a supported link',
        paragraphs: [
          'Platform links: youtube.com, youtu.be and instagram.com posts and reels.',
          'Direct files: any public URL ending in MP4, WebM, MOV, MP3, M4A or a common image format.',
          'Manifest links (.m3u8 and .mpd) are inspected but not downloaded, because they describe a playlist of segments rather than one file.',
        ],
      },
      {
        heading: 'What SaveVideo does not do',
        paragraphs: [
          'It does not bypass DRM, logins, paywalls or private accounts. It does not keep your links, and it does not host a library of downloaded media.',
        ],
      },
    ],
    faqs: [
      {
        id: 'sites',
        question: 'Which sites are supported?',
        answer:
          'YouTube and Instagram links, plus direct media URLs that end in a video, audio or image extension. Other platforms are not supported yet.',
      },
      {
        id: 'fails',
        question: 'Why does my link fail?',
        answer:
          'Common causes: the link is private, the file is larger than 100 MB, the host blocks server requests, or the URL points at a page rather than a media file.',
      },
      {
        id: 'limit',
        question: 'Is there a file size limit?',
        answer:
          'Yes, 100 MB per file. The limit is checked after the download starts, so an oversized file is discarded rather than stored.',
      },
      {
        id: 'retain',
        question: 'Do you keep my downloads?',
        answer:
          'No. Files live in a temporary directory with a short TTL and are deleted after delivery or expiry. Links are never stored in a database.',
      },
    ],
    related: [
      {
        path: '/youtube-video-downloader',
        label: 'YouTube video downloader',
        description: 'Save YouTube videos in the best available quality.',
      },
      {
        path: '/instagram-reel-downloader',
        label: 'Instagram reel downloader',
        description: 'Save public Instagram reels as HD MP4.',
      },
      {
        path: '/instagram-audio-downloader',
        label: 'Instagram audio downloader',
        description: 'Extract reel audio as an M4A file.',
      },
    ],
  },
  {
    path: '/tiktok-video-downloader',
    title: 'TikTok Video Downloader — Save TikTok Videos Free | SaveVideo',
    description:
      'Download public TikTok videos as MP4 in the best available quality, or save the sound as M4A. Free, no signup, no watermark added by SaveVideo.',
    badge: 'TikTok · Videos',
    h1: 'TikTok Video',
    h1Accent: 'Downloader',
    intro:
      'Paste a public TikTok link and save the video as MP4, or keep just the sound as M4A. No account and no app needed.',
    sections: [
      {
        heading: 'How to save a TikTok video',
        paragraphs: [
          'Open the video in TikTok, tap Share and choose Copy link. Short share links from vm.tiktok.com and full tiktok.com/@user/video links both work.',
          'Paste the link above and press Download. SaveVideo opens the post, confirms it is public, and lists the real video qualities available.',
          'Choose a resolution to save the MP4, or choose the audio option if you only want the sound. The temporary copy on our server is removed once the transfer finishes.',
        ],
      },
      {
        heading: 'Quality and watermark',
        paragraphs: [
          'SaveVideo does not add a watermark to anything it downloads. For most public videos the file is the clean upload rather than the version TikTok shares into other apps.',
          'If the creator baked a caption, sticker or effect into the video itself, that is part of the picture and cannot be removed without editing the file. SaveVideo does not edit content.',
        ],
      },
      {
        heading: 'What is not supported',
        paragraphs: [
          'Private accounts, friends-only posts and region-locked videos cannot be fetched because they require a logged-in session. SaveVideo does not log in or bypass those settings.',
          'Photo slideshows have no video track, so there is nothing to save. TikTok audio is available whenever the post contains a video.',
        ],
      },
    ],
    faqs: [
      {
        id: 'watermark',
        question: 'Does SaveVideo add a watermark to TikTok videos?',
        answer:
          'No. SaveVideo never adds a watermark. A caption or effect that the creator baked into the video itself will still be visible.',
      },
      {
        id: 'short-link',
        question: 'Do short vm.tiktok.com links work?',
        answer:
          'Yes. Paste the short share link exactly as copied and SaveVideo resolves it to the full post before downloading.',
      },
      {
        id: 'private',
        question: 'Can I download a private TikTok?',
        answer:
          'No. Only public posts can be inspected. Private, friends-only and region-locked videos require a login that SaveVideo does not use.',
      },
      {
        id: 'audio',
        question: 'Can I save just the sound?',
        answer:
          'Yes. Choose the audio-only option and SaveVideo extracts the original track as an M4A file.',
      },
    ],
    related: [
      {
        path: '/instagram-reel-downloader',
        label: 'Instagram reel downloader',
        description: 'Save public Instagram reels as HD MP4.',
      },
      {
        path: '/youtube-shorts-downloader',
        label: 'YouTube Shorts downloader',
        description: 'Save vertical Shorts in their original resolution.',
      },
      {
        path: '/save-video-from-link',
        label: 'Save video from a link',
        description: 'Works with any public video or direct media URL.',
      },
    ],
  },
];

export const ROUTES: RouteContent[] = [HOME_ROUTE, ...LANDING_ROUTES];
export const TOOL_ROUTES: RouteContent[] = LANDING_ROUTES;

export function normalizePath(pathname: string): string {
  const withoutQuery = pathname.split('?')[0] ?? '/';
  const withoutHash = withoutQuery.split('#')[0] ?? '/';
  if (withoutHash.length > 1 && withoutHash.endsWith('/')) {
    return withoutHash.slice(0, -1);
  }
  return withoutHash === '' ? '/' : withoutHash;
}

export function getRoute(pathname: string): RouteContent | undefined {
  const normalized = normalizePath(pathname);
  return ROUTES.find((route) => route.path === normalized);
}

export function canonicalUrl(path: string): string {
  return path === '/' ? `${SITE_URL}/` : `${SITE_URL}${path}/`;
}

/** Internal link target that resolves to a prerendered directory index. */
export function routeHref(path: string): string {
  return path === '/' ? '/' : `${path}/`;
}
