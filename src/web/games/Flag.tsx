import { lazy, type ComponentType } from 'react';
import type { QuizView } from '../../shared/protocol.ts';
import { NotLoaded } from '../ui.tsx';

const Picture = ({ src, alt, grey }: { src: string; alt: string; grey?: boolean }) => <img src={src} alt={alt} className={`block aspect-[4/3] w-full transition-[filter] duration-500 ${grey ? 'grayscale' : ''}`} />;
/** All flags together are large, so they only come along when someone plays alone. */
const OwnPicture = lazy<ComponentType<{ code: string; alt: string; grey?: boolean }>>(() =>
  import('virtual:flags').then(
    ({ default: flags }) => ({ default: ({ code, ...rest }) => <Picture src={`data:image/svg+xml,${encodeURIComponent(flags[code])}`} {...rest} /> }),
    () => ({ default: () => <NotLoaded text="De vlaggen konden niet laden." /> }),
  ),
);

/** A flag by its random name; the server or this device knows the country behind it. Give it a key, or the previous flag stays until this one has arrived. */
export const Flag = ({ view, flag, ...rest }: { view: QuizView<unknown>; flag: string; alt: string; grey?: boolean }) =>
  view.codes ? <OwnPicture code={view.codes[flag]} {...rest} /> : <Picture src={`/api/flag/${flag}`} {...rest} />;
