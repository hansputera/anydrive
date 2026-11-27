import { File, FileArchive, FileAudio, FileImage, FileText, FileVideo, Folder } from 'lucide-react';
import { cn, fileCategoryOf } from '@/lib/utils';

export function FolderGlyph({ className, muted }: { className?: string; muted?: boolean }) {
  return (
    <svg viewBox="0 0 24 20" aria-hidden="true" className={cn('h-7 w-8', className)}>
      <path
        d="M1.5 3.2A2.2 2.2 0 0 1 3.7 1h5.1c.6 0 1.2.2 1.6.7L12 3.3h8.3a2.2 2.2 0 0 1 2.2 2.2v11.3a2.2 2.2 0 0 1-2.2 2.2H3.7a2.2 2.2 0 0 1-2.2-2.2V3.2Z"
        fill={muted ? 'var(--muted-foreground)' : 'var(--folder)'}
        opacity={muted ? 0.45 : 0.9}
      />
      <path d="M1.5 6.2h21v10.6a2.2 2.2 0 0 1-2.2 2.2H3.7a2.2 2.2 0 0 1-2.2-2.2V6.2Z" fill={muted ? 'var(--muted-foreground)' : 'var(--folder)'} opacity={muted ? 0.25 : 0.55} />
    </svg>
  );
}

export function FileTypeIcon({
  name,
  contentType,
  className,
}: {
  name: string;
  contentType?: string | null;
  className?: string;
}) {
  const category = fileCategoryOf(name, contentType);
  const Icon =
    category === 'image'
      ? FileImage
      : category === 'video'
        ? FileVideo
        : category === 'audio'
          ? FileAudio
          : category === 'pdf' || category === 'text' || category === 'docx'
            ? FileText
            : category === 'archive'
              ? FileArchive
              : File;
  const colors: Record<string, string> = {
    image: 'text-[#1a73e8] bg-[#e8f0fe] dark:bg-[#1a3050]',
    pdf: 'text-[#d93025] bg-[#fce8e6] dark:bg-[#3c1f1d]',
    docx: 'text-[#2b579a] bg-[#e8eef8] dark:text-[#a8c7fa] dark:bg-[#1b2a44]',
    video: 'text-[#8430ce] bg-[#f3e8fd] dark:bg-[#332044]',
    audio: 'text-[#e37400] bg-[#fef1e0] dark:bg-[#3d2a13]',
    text: 'text-[#188038] bg-[#e6f4ea] dark:bg-[#173326]',
    archive: 'text-[#5f6368] bg-[#f0f4f9] dark:bg-[#2d2e31]',
    other: 'text-[#5f6368] bg-[#f0f4f9] dark:bg-[#2d2e31]',
  };
  return (
    <span className={cn('flex h-9 w-9 items-center justify-center rounded-lg', colors[category], className)}>
      <Icon className="h-5 w-5" strokeWidth={1.7} />
    </span>
  );
}

export function EntryIcon({ entry }: { entry: { kind: 'file' | 'folder'; name: string; contentType?: string | null } }) {
  if (entry.kind === 'folder') return <FolderGlyph />;
  return <FileTypeIcon name={entry.name} contentType={entry.contentType} />;
}

export { Folder };
