import { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import styles from './walnut.module.css';

import { useExternalLinks } from '/@/renderer/store/settings.store';
import { AppIconSelection, Icon } from '/@/shared/components/icon/icon';
import { Tooltip } from '/@/shared/components/tooltip/tooltip';

interface OutLink {
    href: string;
    icon: AppIconSelection;
    label: string;
}

type WalnutExternalLinksProps =
    | {
          albumArtist?: string;
          albumName?: string;
          kind: 'album';
          mbzId?: null | string;
          mbzReleaseGroupId?: null | string;
      }
    | { artistName?: string; kind: 'artist'; mbzId?: null | string }
    // Recordings of a piece of classical music
    | { kind: 'piece'; search: string };

const enc = encodeURIComponent;

type Links = (false | null | OutLink | undefined)[];
type Settings = ReturnType<typeof useExternalLinks>;

// Same URL patterns as the classic album / artist detail pages
const getLinks = (
    props: Exclude<WalnutExternalLinksProps, { kind: 'piece' }>,
    settings: Settings,
    t: TFunction,
): Links => {
    const isAlbum = props.kind === 'album';
    const artist = (isAlbum ? props.albumArtist : props.artistName) || '';
    const album = isAlbum ? props.albumName || '' : '';
    const search = [artist, album].filter(Boolean).join(' ').trim();
    const searchKind = isAlbum ? 'albums' : 'artists';
    const listenBrainzId = isAlbum ? props.mbzReleaseGroupId : props.mbzId;

    return [
        settings.albumOfTheYear &&
            !!search && {
                href: `https://www.albumoftheyear.org/search/${searchKind}/?q=${enc(search)}`,
                icon: 'brandAlbumOfTheYear',
                label: t('action.openIn.albumoftheyear'),
            },
        settings.lastFM &&
            !!artist &&
            (!isAlbum || !!album) && {
                href: `https://www.last.fm/music/${enc(artist)}${isAlbum ? `/${enc(album)}` : ''}`,
                icon: 'brandLastfm',
                label: t('action.openIn.lastfm'),
            },
        settings.musicBrainz &&
            !!props.mbzId && {
                href: `https://musicbrainz.org/${isAlbum ? 'release' : 'artist'}/${props.mbzId}`,
                icon: 'brandMusicBrainz',
                label: t('action.openIn.musicbrainz'),
            },
        settings.listenBrainz &&
            (!!listenBrainzId || !!search) && {
                href: listenBrainzId
                    ? `https://listenbrainz.org/${isAlbum ? 'album' : 'artist'}/${listenBrainzId}`
                    : `https://listenbrainz.org/search/?search_term=${enc(search)}`,
                icon: 'brandListenBrainz',
                label: t('action.openIn.listenbrainz'),
            },
        settings.rateYourMusic &&
            !!search && {
                href: `https://rateyourmusic.com/search?searchterm=${enc(search)}&searchtype=${isAlbum ? 'l' : 'a'}`,
                icon: 'brandRateYourMusic',
                label: t('action.openIn.rateyourmusic'),
            },
    ];
};

const getPieceLinks = (search: string, settings: Settings, t: TFunction): Links => [
    settings.lastFM && {
        href: `https://www.last.fm/search/albums?q=${enc(search)}`,
        icon: 'brandLastfm',
        label: t('action.openIn.lastfm'),
    },
    settings.musicBrainz && {
        href: `https://musicbrainz.org/search?type=release&query=${enc(search)}`,
        icon: 'brandMusicBrainz',
        label: t('action.openIn.musicbrainz'),
    },
    settings.rateYourMusic && {
        href: `https://rateyourmusic.com/search?searchterm=${enc(search)}&searchtype=l`,
        icon: 'brandRateYourMusic',
        label: t('action.openIn.rateyourmusic'),
    },
];

export const WalnutExternalLinks = (props: WalnutExternalLinksProps) => {
    const { t } = useTranslation();
    const settings = useExternalLinks();

    if (!settings.externalLinks) return null;

    const links =
        props.kind === 'piece'
            ? getPieceLinks(props.search, settings, t)
            : getLinks(props, settings, t);
    const enabled = links.filter((link): link is OutLink => !!link);
    if (!enabled.length) return null;

    return (
        <nav aria-label={t('common.externalLinks')} className={styles.outlinks}>
            {enabled.map((link) => (
                <Tooltip key={link.icon} label={link.label} openDelay={200}>
                    <a
                        aria-label={link.label}
                        className={styles.outlink}
                        href={link.href}
                        rel="noopener noreferrer"
                        target="_blank"
                    >
                        <Icon icon={link.icon} size={22} />
                    </a>
                </Tooltip>
            ))}
        </nav>
    );
};
