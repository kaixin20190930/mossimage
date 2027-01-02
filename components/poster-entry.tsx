import Link from 'next/link';
import Image from 'next/image';
import type { Origin } from '@/lib/series';

export function PosterEntry({ from }: { from: Exclude<Origin, 'editor'> }) {
  return (
    <Link className="poster-entry" href={`/json-layout/?preset=night-jazz&from=${from}#editor`}>
      <Image
        src="/images/night-jazz.webp"
        width={76}
        height={76}
        alt="NIGHT JAZZ with a red trumpet and yellow type"
      />
      <span>
        <strong>Design the layout. Let AI create the artwork.</strong>
        <small>Change the headline, illustration and show times. Keep the layout for your next event.</small>
        <b>Try this layout with my text →</b>
      </span>
    </Link>
  );
}
