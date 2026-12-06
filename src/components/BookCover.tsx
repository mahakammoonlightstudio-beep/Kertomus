import type { CSSProperties } from 'react';
import type { Project } from '../types';
import { coverMonogram, coverPalette, isCoverDataUrl } from '../lib/cover';

/**
 * A book's face.
 *
 * With a chosen image it is a photograph behind a subtle spine; without one it
 * is a printed cloth cover: two initials, a hairline rule and the genre set in
 * small caps. Same shape either way, so the shelf never reflows.
 */
export function BookCover({
  project,
  size = 'md',
  className = ''
}: {
  project: Pick<Project, 'name' | 'genre' | 'format' | 'cover'>;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const cover = isCoverDataUrl(project.cover) ? project.cover : '';
  const palette = coverPalette(project.name || 'Untitled');
  const style = {
    '--cv-a': palette.a,
    '--cv-b': palette.b,
    '--cv-ink': palette.ink,
    '--cv-rule': palette.rule
  } as CSSProperties;

  return (
    <span className={`book-cover cover-${size} ${className}`.trim()} style={style} aria-hidden="true">
      {cover ? (
        <>
          <img src={cover} alt="" draggable={false} />
          <span className="bc-sheen" />
        </>
      ) : (
        <span className="bc-cloth">
          <span className="bc-rule" />
          <span className="bc-genre">{project.genre || 'Novel'}</span>
          <span className="bc-mark">{coverMonogram(project.name)}</span>
          <span className="bc-name">{project.name || 'Untitled'}</span>
          <span className="bc-colophon">K</span>
        </span>
      )}
      <span className="bc-spine" />
    </span>
  );
}
